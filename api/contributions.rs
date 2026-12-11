use chrono::{Datelike, NaiveDate, Utc};
use dakshck::{Calendar, Day, service};
use serde_json::{Value, json};
use vercel_runtime::{Error, Request, Response, ResponseBody, run, service_fn};

fn parse(data: &Value, first: NaiveDate, last: NaiveDate) -> Option<Calendar> {
    if data.get("errors").is_some() {
        return None;
    }
    let weeks = data
        .pointer("/data/user/contributionsCollection/contributionCalendar/weeks")?
        .as_array()?;
    let mut days = Vec::new();
    for week in weeks {
        for row in week["contributionDays"].as_array()? {
            let date = NaiveDate::parse_from_str(row["date"].as_str()?, "%Y-%m-%d").ok()?;
            if date < first || date > last {
                continue;
            }
            let level = [
                "NONE",
                "FIRST_QUARTILE",
                "SECOND_QUARTILE",
                "THIRD_QUARTILE",
                "FOURTH_QUARTILE",
            ]
            .iter()
            .position(|l| Some(*l) == row["contributionLevel"].as_str())?
                as u8;
            days.push(Day {
                date: date.to_string(),
                count: row["contributionCount"].as_u64()?.try_into().ok()?,
                level,
            });
        }
    }
    days.sort_by(|a, b| a.date.cmp(&b.date));
    days.dedup_by(|a, b| a.date == b.date);
    if days.len() != (last - first).num_days() as usize + 1 {
        return None;
    }
    Some(Calendar {
        captured: last.to_string(),
        days,
    })
}
async fn load() -> Option<Calendar> {
    let token = std::env::var("GITHUB_TOKEN")
        .ok()
        .filter(|s| !s.is_empty())?;
    let now = Utc::now();
    let first = NaiveDate::from_ymd_opt(now.year(), 1, 1)?;
    let query = "query Calendar($from:DateTime!,$to:DateTime!){user(login:\"dakshck\"){contributionsCollection(from:$from,to:$to){contributionCalendar{weeks{contributionDays{date contributionCount contributionLevel}}}}}}";
    let data=service::client().ok()?.post("https://api.github.com/graphql").bearer_auth(token).json(&json!({"query":query,"variables":{"from":format!("{first}T00:00:00Z"),"to":now.to_rfc3339()}})).send().await.ok()?.error_for_status().ok()?.json().await.ok()?;
    parse(&data, first, now.date_naive())
}
async fn payload() -> Value {
    if let Some(cal) = load().await {
        return json!({"source":"GitHub","calendar":cal});
    }
    let cal: Calendar =
        serde_json::from_str(include_str!("../content/calendar.json")).expect("validated calendar");
    json!({"source":"Snapshot","calendar":cal})
}
async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    if req.method() != "GET" {
        return service::response(405, json!({"error":"Method not allowed"}), 0);
    }
    service::response(200, payload().await, 1800)
}
#[tokio::main]
async fn main() -> Result<(), Error> {
    if std::env::args().nth(1).as_deref() == Some("--local") {
        println!("{}", payload().await);
        return Ok(());
    }
    run(service_fn(handler)).await
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validated_day() {
        let d = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        let data = json!({"data":{"user":{"contributionsCollection":{"contributionCalendar":{"weeks":[{"contributionDays":[{"date":"2026-01-01","contributionCount":3,"contributionLevel":"SECOND_QUARTILE"}]}]}}}}});
        assert_eq!(parse(&data, d, d).unwrap().days[0].count, 3);
        assert!(parse(&data, d, d.succ_opt().unwrap()).is_none());
    }
}

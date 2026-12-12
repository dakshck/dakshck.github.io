use crate::Calendar;
use std::fmt::Write;
const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

fn date_parts(date: &str) -> Option<(usize, usize, usize)> {
    let mut parts = date.split('-').map(|n| n.parse::<usize>());
    let (y, m, d) = (
        parts.next()?.ok()?,
        parts.next()?.ok()?,
        parts.next()?.ok()?,
    );
    (date.len() == 10
        && (1970..=9999).contains(&y)
        && (1..=12).contains(&m)
        && (1..=31).contains(&d))
    .then_some((y, m, d))
}

pub fn render(calendar: &Calendar, source: &str) -> String {
    let mut cells = String::new();
    let mut months = String::new();
    let Some(first) = calendar.days.first().and_then(|d| date_parts(&d.date)) else {
        return "<p>No contribution dates are available.</p>".into();
    };
    let (y, m, d) = first;
    let year = y - usize::from(m < 3);
    let start = (year + year / 4 - year / 100
        + year / 400
        + [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4][m - 1]
        + d)
        % 7;
    let mut total = 0u64;
    for (i, day) in calendar.days.iter().enumerate() {
        let Some((_, m, d)) = date_parts(&day.date) else {
            continue;
        };
        let column = (start + i) / 7 + 1;
        if d == 1 || i == 0 {
            write!(
                months,
                r#"<span style="grid-column:{column}">{}</span>"#,
                MONTHS[m - 1]
            )
            .unwrap();
        }
        total += u64::from(day.count);
        let count = day.count;
        let unit = if count == 1 {
            "contribution"
        } else {
            "contributions"
        };
        let label = format!("{} · {count} {unit}", day.date);
        let digit = if count == 0 {
            String::new()
        } else {
            count.to_string()
        };
        let tab = if i + 1 == calendar.days.len() { 0 } else { -1 };
        let date = &day.date;
        write!(cells,r#"<button type="button" class="heat-cell intensity-{}" tabindex="{tab}" aria-label="{label}" data-date="{date}" data-count="{count}" style="grid-column:{column};grid-row:{}">{digit}</button>"#,day.level.min(4),(start+i)%7+1).unwrap();
    }
    let captured = crate::escape(&calendar.captured);
    let summary = if total == 1 {
        "contribution"
    } else {
        "contributions"
    };
    format!(
        r#"<div class="calendar-caption"><strong>{total} {summary}</strong><span>{source} · {captured}</span></div><div class="calendar-layout"><div class="weekdays" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span></div><div class="calendar-scroll"><div class="calendar-strip"><div class="calendar-months" aria-hidden="true">{months}</div><div class="calendar-days" role="group" aria-label="Daily GitHub contributions">{cells}</div></div></div></div><div class="calendar-tooltip" hidden aria-hidden="true"><time></time><strong></strong></div><div class="calendar-foot"><output class="calendar-hint" aria-live="polite">Explore a day</output><span class="heat-key">Less <i></i><i></i><i></i><i></i><i></i> More</span></div>"#
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn january_alignment() {
        let cal = serde_json::from_str(include_str!("../content/calendar.json")).unwrap();
        let html = render(&cal, "Snapshot");
        assert!(html.contains("grid-column:1;grid-row:5"));
        assert_eq!(html.matches("class=\"heat-cell ").count(), cal.days.len());
    }
}

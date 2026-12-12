use chrono::{DateTime, Utc};
use dakshck::{
    repositories::{Repositories, Repository},
    service,
};
use reqwest::Client;
use serde_json::{Value, json};
use vercel_runtime::{Error, Request, Response, ResponseBody, run, service_fn};

async fn github(client: &Client, path: &str) -> Option<Value> {
    let mut req = client.get(format!("https://api.github.com/{path}"));
    if let Ok(token) = std::env::var("GITHUB_TOKEN")
        && !token.is_empty()
    {
        req = req.bearer_auth(token);
    }
    let res = req.send().await.ok()?;
    if res.status().as_u16() == 409 && path.contains("/commits?") {
        return Some(json!([])); // An empty repository has no commits.
    }
    res.error_for_status().ok()?.json().await.ok()
}

fn public_name(repo: &Value) -> Option<&str> {
    let name = repo["name"].as_str()?;
    (repo["private"] == false
        && repo["owner"]["login"] == "dakshck"
        && !name.is_empty()
        && name != "."
        && name != ".."
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c)))
    .then_some(name)
}

async fn load() -> Option<Repositories> {
    let client = service::client().ok()?;
    let mut items = vec![];
    for page in 1.. {
        let data = github(
            &client,
            &format!("users/dakshck/repos?type=owner&per_page=100&page={page}"),
        )
        .await?;
        let rows = data.as_array()?;
        for batch in rows.chunks(6) {
            let mut jobs = tokio::task::JoinSet::new();
            for repo in batch {
                let Some(name) = public_name(repo).map(str::to_owned) else {
                    continue;
                };
                let language = repo["language"].as_str().map(str::to_owned);
                let http = client.clone();
                jobs.spawn(async move {
                    // A push to a side branch is not a commit on the default branch.
                    let commits =
                        github(&http, &format!("repos/dakshck/{name}/commits?per_page=1")).await?;
                    if commits.as_array()?.is_empty() {
                        return Some(None);
                    }
                    let date = commits.pointer("/0/commit/committer/date")?.as_str()?;
                    let committed = DateTime::parse_from_rfc3339(date)
                        .ok()?
                        .to_utc()
                        .format("%FT%TZ")
                        .to_string();
                    Some(Some(Repository {
                        name,
                        language,
                        committed,
                    }))
                });
            }
            while let Some(job) = jobs.join_next().await {
                if let Some(repo) = job.ok()?? {
                    items.push(repo);
                }
            }
        }
        if rows.len() < 100 {
            break;
        }
    }
    items.sort_by(|a, b| b.committed.cmp(&a.committed).then(a.name.cmp(&b.name)));
    Some(Repositories {
        captured: Utc::now().date_naive().to_string(),
        items,
    })
}

async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    if req.method() != "GET" {
        return service::response(405, json!({"error":"Method not allowed"}), 0);
    }
    match load().await {
        Some(list) => service::response(200, json!(list), 300),
        None => service::response(503, json!({"error":"GitHub unavailable"}), 60),
    }
}
#[tokio::main]
async fn main() -> Result<(), Error> {
    if std::env::args().nth(1).as_deref() == Some("--local") {
        println!("{}", json!(load().await));
        return Ok(());
    }
    run(service_fn(handler)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_public_owner_repositories() {
        let mut row = json!({"owner":{"login":"dakshck"},"private":false,"name":"filepeek"});
        assert_eq!(public_name(&row), Some("filepeek"));
        row["private"] = json!(true);
        assert!(public_name(&row).is_none());
        row["private"] = json!(false);
        row["owner"]["login"] = json!("other");
        assert!(public_name(&row).is_none());
    }
}

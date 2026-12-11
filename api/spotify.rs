use dakshck::service;
use reqwest::{Client, StatusCode};
use serde_json::{Value, json};
use std::{
    env,
    sync::OnceLock,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;
use vercel_runtime::{Error, Request, Response, ResponseBody, run, service_fn};

#[derive(Default)]
struct Credentials {
    access: String,
    until: Option<Instant>,
    rotation: Option<String>,
}
static AUTH: OnceLock<Mutex<Credentials>> = OnceLock::new();
#[derive(Debug)]
enum Failure {
    Unavailable,
    RateLimit(u32),
    Unauthorized,
}
impl From<reqwest::Error> for Failure {
    fn from(_: reqwest::Error) -> Self {
        Self::Unavailable
    }
}
async fn access(client: &Client, force: bool) -> Result<String, Failure> {
    let mut auth = AUTH.get_or_init(Default::default).lock().await;
    if !force && auth.until.is_some_and(|t| t > Instant::now()) {
        return Ok(auth.access.clone());
    }
    let var = |name| {
        env::var(name)
            .ok()
            .filter(|s| !s.is_empty())
            .ok_or(Failure::Unauthorized)
    };
    let refresh = auth
        .rotation
        .clone()
        .map(Ok)
        .unwrap_or_else(|| var("SPOTIFY_REFRESH_TOKEN"))?;
    let res = client
        .post("https://accounts.spotify.com/api/token")
        .basic_auth(
            var("SPOTIFY_CLIENT_ID")?,
            Some(var("SPOTIFY_CLIENT_SECRET")?),
        )
        .form(&[
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh.as_str()),
        ])
        .send()
        .await?;
    if !res.status().is_success() {
        return Err(classify(&res));
    }
    let data: Value = res.json().await?;
    auth.access = data["access_token"]
        .as_str()
        .ok_or(Failure::Unauthorized)?
        .into();
    auth.until = Some(
        Instant::now()
            + Duration::from_secs(
                data["expires_in"].as_u64().unwrap_or(3600).clamp(60, 86400) - 45,
            ),
    );
    if let Some(token) = data["refresh_token"].as_str() {
        auth.rotation = Some(token.to_owned())
    }
    Ok(auth.access.clone())
}
fn classify(r: &reqwest::Response) -> Failure {
    match r.status().as_u16() {
        401 | 403 => Failure::Unauthorized,
        429 => Failure::RateLimit(
            r.headers()
                .get("Retry-After")
                .and_then(|v| v.to_str().ok()?.parse().ok())
                .unwrap_or(60)
                .clamp(1, 86400),
        ),
        _ => Failure::Unavailable,
    }
}
async fn get(client: &Client, path: &str) -> Result<Value, Failure> {
    for attempt in 0..2 {
        let token = access(client, attempt == 1).await?;
        let r = client
            .get(format!("https://api.spotify.com/v1/me/player/{path}"))
            .bearer_auth(token)
            .send()
            .await?;
        if r.status() == StatusCode::NO_CONTENT {
            return Ok(Value::Null);
        }
        if r.status() == StatusCode::UNAUTHORIZED && attempt == 0 {
            continue;
        }
        if !r.status().is_success() {
            return Err(classify(&r));
        }
        return Ok(r.json().await?);
    }
    Err(Failure::Unauthorized)
}
fn track(item: &Value, status: &str) -> Option<Value> {
    let title = item["name"].as_str()?;
    let url = item
        .pointer("/external_urls/spotify")?
        .as_str()?
        .strip_prefix("https://open.spotify.com/track/")?;
    if title.is_empty() || url.is_empty() || !url.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return None;
    }
    let artist = item["artists"]
        .as_array()?
        .iter()
        .filter_map(|a| a["name"].as_str())
        .collect::<Vec<_>>()
        .join(", ");
    let image = item
        .pointer("/album/images")
        .and_then(Value::as_array)
        .and_then(|imgs| {
            imgs.iter().rev().find_map(|i| {
                i["url"]
                    .as_str()
                    .filter(|s| s.starts_with("https://i.scdn.co/"))
            })
        });
    Some(
        json!({"status":status,"title":title,"artist":artist,"album":item.pointer("/album/name").and_then(Value::as_str),"duration_ms":item["duration_ms"].as_u64(),"url":format!("https://open.spotify.com/track/{url}"),"image":image}),
    )
}
fn current_track(now: &Value, observed_at: i64) -> Option<Value> {
    if now["is_playing"] != true {
        return None;
    }
    let mut song = track(&now["item"], "playing")?;
    song["progress_ms"] = json!(now["progress_ms"].as_u64());
    song["observed_at"] = json!(observed_at);
    Some(song)
}
fn last_track(history: &Value) -> Option<Value> {
    let row = history.pointer("/items/0")?;
    let mut song = track(&row["track"], "recent")?;
    song["played_at"] = json!(row["played_at"].as_str());
    Some(song)
}
async fn load() -> Result<Value, Failure> {
    let c = service::client()?;
    let now = get(&c, "currently-playing").await?;
    if let Some(song) = current_track(&now, chrono::Utc::now().timestamp_millis()) {
        return Ok(song);
    }
    let paused = track(&now["item"], "paused");
    match get(&c, "recently-played?limit=1").await {
        Ok(v) => Ok(last_track(&v)
            .or(paused)
            .unwrap_or_else(|| json!({"status":"empty"}))),
        Err(e) => paused.ok_or(e),
    }
}
async fn payload() -> (Value, u32) {
    match load().await {
        Ok(v) => (v, 40),
        Err(Failure::Unauthorized) => (json!({"status":"unavailable"}), 60),
        Err(Failure::RateLimit(t)) => (json!({"status":"rate-limited"}), t),
        Err(Failure::Unavailable) => (json!({"status":"unavailable"}), 30),
    }
}
async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    if req.method() != "GET" {
        return service::response(405, json!({"error":"Method not allowed"}), 0);
    }
    let (body, ttl) = payload().await;
    service::response(200, body, ttl)
}
#[tokio::main]
async fn main() -> Result<(), Error> {
    if env::args().nth(1).as_deref() == Some("--local") {
        println!("{}", payload().await.0);
        return Ok(());
    }
    run(service_fn(handler)).await
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn distinguishes_active_and_last_listened() {
        let item = json!({"name":"Sample","artists":[{"name":"Artist"}],"external_urls":{"spotify":"https://open.spotify.com/track/abc"},"album":{"name":"Record"},"duration_ms":183000});
        let active = json!({"item":item,"is_playing":true,"progress_ms":42000});
        let song = current_track(&active, 1710000000000).unwrap();
        assert_eq!(song["progress_ms"], 42000);
        assert_eq!(song["duration_ms"], 183000);
        assert_eq!(song["status"], "playing");
        assert!(current_track(&json!({"item":item,"is_playing":false}), 1).is_none());
        assert!(current_track(&Value::Null, 1).is_none());
        let time = "2026-12-11T07:12:00Z";
        let recent = last_track(&json!({"items":[{"track":item,"played_at":time}]})).unwrap();
        assert_eq!(recent["status"], "recent");
        assert_eq!(recent["played_at"], time);
        assert!(recent.get("progress_ms").is_none());
        assert!(last_track(&json!({"items":[]})).is_none());
    }
    #[test]
    fn limited_fields() {
        let mut t = json!({"name":"Fixture","artists":[{"name":"Artist"}],"external_urls":{"spotify":"https://open.spotify.com/track/abc"},"album":{"images":[{"url":"https://i.scdn.co/image/test"}]},"private":"never output"});
        for status in ["recent", "playing", "paused"] {
            let p = track(&t, status).unwrap();
            assert_eq!(p["status"], status);
            assert!(p.get("private").is_none());
        }
        t["external_urls"]["spotify"] = json!("https://example.org");
        assert!(track(&t, "playing").is_none());
    }
}

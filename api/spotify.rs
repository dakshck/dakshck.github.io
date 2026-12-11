
use dakshck::service;
use reqwest::Client;
use serde_json::{Value, json};
use std::env;
use vercel_runtime::{
    Error, Request, Response, ResponseBody, run, service_fn,
};

#[derive(Debug)]
enum Failure {
    Unavailable,
    RateLimit(u32),
}

impl From<reqwest::Error> for Failure {
    fn from(_: reqwest::Error) -> Self {
        Self::Unavailable
    }
}

async fn get(
    client: &Client,
    username: &str,
    endpoint: &str,
) -> Result<Value, Failure> {
    let url = format!(
        "https://api.listenbrainz.org/1/user/{username}/{endpoint}"
    );

    let response = client
        .get(url)
        .header("Accept", "application/json")
        .header("User-Agent", "dakshck-portfolio/2.0")
        .send()
        .await?;

    if response.status().as_u16() == 429 {
        let retry = response
            .headers()
            .get("Retry-After")
            .and_then(|v| v.to_str().ok()?.parse::<u32>().ok())
            .unwrap_or(60)
            .clamp(1, 86400);

        return Err(Failure::RateLimit(retry));
    }

    if !response.status().is_success() {
        return Err(Failure::Unavailable);
    }

    Ok(response.json().await?)
}

fn spotify_url(info: &Value) -> Option<String> {
    for key in ["spotify_id", "origin_url"] {
        if let Some(raw) = info[key].as_str() {
            let id = raw
                .strip_prefix("https://open.spotify.com/track/")
                .or_else(|| raw.strip_prefix("spotify:track:"))
                .map(|s| s.split(['?', '#']).next().unwrap_or(""));

            if let Some(id) = id {
                if !id.is_empty()
                    && id.bytes().all(|b| b.is_ascii_alphanumeric())
                {
                    return Some(format!(
                        "https://open.spotify.com/track/{id}"
                    ));
                }
            }
        }
    }

    None
}

fn track(row: &Value, status: &str) -> Option<Value> {
    let metadata = &row["track_metadata"];
    let info = &metadata["additional_info"];

    let title = metadata["track_name"].as_str()?;
    let artist = metadata["artist_name"].as_str()?;

    if title.is_empty() || artist.is_empty() {
        return None;
    }

    let duration = info["duration_ms"]
        .as_u64()
        .or_else(|| {
            info["duration"]
                .as_u64()
                .and_then(|v| v.checked_mul(1000))
        });

    let image = ["cover_art_url", "image_url"]
        .iter()
        .find_map(|key| {
            info[*key].as_str().filter(|url| {
                url.starts_with("https://i.scdn.co/")
            })
        });

    let mut song = json!({
        "status": status,
        "title": title,
        "artist": artist,
        "album": metadata["release_name"].as_str(),
        "duration_ms": duration,
        "url": spotify_url(info),
        "image": image
    });

    if status == "recent" {
        song["played_at"] = json!(
            row["listened_at"]
                .as_i64()
                .and_then(|ts| {
                    chrono::DateTime::<chrono::Utc>
                        ::from_timestamp(ts, 0)
                })
                .map(|time| time.to_rfc3339())
        );
    }

    Some(song)
}

async fn load() -> Result<Value, Failure> {
    let username = env::var("LISTENBRAINZ_USERNAME")
        .unwrap_or_else(|_| "dakshck".to_owned());

    if username.is_empty()
        || !username.bytes().all(|b| {
            b.is_ascii_alphanumeric() || b == b'-' || b == b'_'
        })
    {
        return Err(Failure::Unavailable);
    }

    let client = service::client()?;

    // Check currently playing first.
    let now = get(
        &client,
        &username,
        "playing-now",
    ).await?;

    if now["payload"]["playing_now"] == true {
        if let Some(row) = now.pointer("/payload/listens/0") {
            if let Some(song) = track(row, "playing") {
                return Ok(song);
            }
        }
    }

    // Otherwise, return the latest completed listen.
    let history = get(
        &client,
        &username,
        "listens?count=1",
    ).await?;

    Ok(
        history
            .pointer("/payload/listens/0")
            .and_then(|row| track(row, "recent"))
            .unwrap_or_else(|| json!({"status": "empty"}))
    )
}

async fn payload() -> (Value, u32) {
    match load().await {
        Ok(value) => (value, 20),

        Err(Failure::RateLimit(seconds)) => (
            json!({"status": "rate-limited"}),
            seconds,
        ),

        Err(Failure::Unavailable) => (
            json!({"status": "unavailable"}),
            30,
        ),
    }
}

async fn handler(
    req: Request,
) -> Result<Response<ResponseBody>, Error> {
    if req.method() != "GET" {
        return service::response(
            405,
            json!({"error": "Method not allowed"}),
            0,
        );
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
    fn maps_listenbrainz_track() {
        let row = json!({
            "listened_at": 1710000000,
            "track_metadata": {
                "track_name": "Sample",
                "artist_name": "Artist",
                "release_name": "Album",
                "additional_info": {
                    "duration_ms": 180000,
                    "spotify_id": "spotify:track:abc"
                }
            }
        });

        let song = track(&row, "playing").unwrap();

        assert_eq!(song["status"], "playing");
        assert_eq!(song["title"], "Sample");
        assert_eq!(song["artist"], "Artist");
        assert_eq!(song["duration_ms"], 180000);
        assert_eq!(
            song["url"],
            "https://open.spotify.com/track/abc"
        );
    }

    #[test]
    fn handles_missing_metadata() {
        assert!(track(&json!({}), "playing").is_none());
    }

    #[test]
    fn rejects_untrusted_spotify_url() {
        let info = json!({
            "spotify_id": "https://example.org/track/abc"
        });

        assert!(spotify_url(&info).is_none());
    }
}

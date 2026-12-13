use dakshck::service;
use reqwest::Client;
use serde_json::{Value, json};
use std::env;
use vercel_runtime::{Error, Request, Response, ResponseBody, run, service_fn};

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

async fn get(client: &Client, username: &str, endpoint: &str) -> Result<Value, Failure> {
    let url = format!("https://api.listenbrainz.org/1/user/{username}/{endpoint}");

    let response = client
        .get(url)
        .timeout(std::time::Duration::from_secs(12))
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

            if let Some(id) = id
                && !id.is_empty()
                && id.bytes().all(|b| b.is_ascii_alphanumeric())
            {
                return Some(format!("https://open.spotify.com/track/{id}"));
            }
        }
    }

    None
}

fn musicbrainz_id(value: &Value) -> Option<&str> {
    value.as_str().filter(|id| {
        id.len() == 36
            && id.bytes().enumerate().all(|(i, c)| {
                if [8, 13, 18, 23].contains(&i) {
                    c == b'-'
                } else {
                    c.is_ascii_hexdigit()
                }
            })
    })
}

fn track_url(metadata: &Value) -> Option<String> {
    let info = &metadata["additional_info"];
    if let Some(url) = info["origin_url"]
        .as_str()
        .and_then(|raw| reqwest::Url::parse(raw).ok())
        && url.scheme() == "https"
        && url.host_str().is_some()
        && url.username().is_empty()
        && url.password().is_none()
    {
        return Some(url.into());
    }
    if let Some(url) = spotify_url(info) {
        return Some(url);
    }
    let mapping = &metadata["mbid_mapping"];
    if info["music_service_name"] == "Spotify" {
        if let Some(url) = mapping["url_rels"].as_array().and_then(|links| {
            links.iter().find_map(|link| {
                link["url"]
                    .as_str()
                    .filter(|url| url.starts_with("https://open.spotify.com/track/"))
            })
        }) {
            return Some(url.to_owned());
        }
        let mut search = reqwest::Url::parse("https://open.spotify.com/search/").ok()?;
        let query = format!(
            "{} {}",
            metadata["track_name"].as_str()?,
            metadata["artist_name"].as_str()?
        );
        search.path_segments_mut().ok()?.pop_if_empty().push(&query);
        return Some(search.into());
    }
    musicbrainz_id(&mapping["recording_mbid"])
        .map(|id| format!("https://musicbrainz.org/recording/{id}"))
}

fn track(row: &Value, status: &str) -> Option<Value> {
    let metadata = &row["track_metadata"];
    let info = &metadata["additional_info"];

    let title = metadata["track_name"].as_str()?;
    let artist = metadata["artist_name"].as_str()?;

    if title.trim().is_empty() || artist.trim().is_empty() {
        return None;
    }

    let duration = info["duration_ms"]
        .as_u64()
        .or_else(|| info["duration"].as_u64().and_then(|v| v.checked_mul(1000)));

    let image = ["cover_art_url", "image_url"]
        .iter()
        .find_map(|key| {
            info[*key]
                .as_str()
                .filter(|url| url.starts_with("https://i.scdn.co/"))
        })
        .map(str::to_owned)
        .or_else(|| {
            musicbrainz_id(&metadata["mbid_mapping"]["caa_release_mbid"])
                .map(|id| format!("https://coverartarchive.org/release/{id}/front-250"))
        });

    let mut song = json!({
        "status": status,
        "title": title,
        "artist": artist,
        "album": metadata["release_name"].as_str(),
        "duration_ms": duration,
        "url": track_url(metadata),
        "image": image
    });

    if status == "recent" {
        song["played_at"] = json!(
            row["listened_at"]
                .as_i64()
                .and_then(|ts| { chrono::DateTime::<chrono::Utc>::from_timestamp(ts, 0) })
                .map(|time| time.to_rfc3339())
        );
    }

    Some(song)
}

fn listener() -> Result<String, Failure> {
    let username = env::var("LISTENBRAINZ_USERNAME").unwrap_or_else(|_| "dakshck".to_owned());

    if username.is_empty()
        || !username
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(Failure::Unavailable);
    }

    Ok(username)
}

async fn recent_listens() -> Result<Value, Failure> {
    let data = get(&service::client()?, &listener()?, "listens?count=5").await?;
    let rows = data
        .pointer("/payload/listens")
        .and_then(Value::as_array)
        .ok_or(Failure::Unavailable)?;
    Ok(json!({"items":rows.iter().filter_map(|row| track(row, "recent")).collect::<Vec<_>>()}))
}

async fn load() -> Result<Value, Failure> {
    let username = listener()?;
    let client = service::client()?;

    // Fetch history alongside presence so a slow response doesn't double the wait.
    // Return a live song immediately and cancel the pending history request.
    let now = get(&client, &username, "playing-now");
    let history = get(&client, &username, "listens?count=1");
    tokio::pin!(now, history);
    let (presence, completed) = tokio::select! {
        presence = &mut now => (presence, None),
        latest = &mut history => (now.await, Some(latest)),
    };
    match presence {
        Ok(now) => {
            if let Some(song) = playing_track(&now) {
                return Ok(song);
            }
        }
        Err(Failure::RateLimit(seconds)) => return Err(Failure::RateLimit(seconds)),
        Err(Failure::Unavailable) => {}
    }
    let history = match completed {
        Some(result) => result?,
        None => history.await?,
    };
    Ok(history
        .pointer("/payload/listens/0")
        .and_then(|row| track(row, "recent"))
        .unwrap_or_else(|| json!({"status": "empty"})))
}

fn playing_track(now: &Value) -> Option<Value> {
    if now["payload"]["playing_now"] == false {
        return None;
    }
    now.pointer("/payload/listens/0")
        .and_then(|row| track(row, "playing"))
}

async fn payload() -> (Value, u32) {
    match load().await {
        Ok(value) => (value, 1),

        Err(Failure::RateLimit(seconds)) => (json!({"status": "rate-limited"}), seconds),

        // Retry a transient outage on the next poll, keeping rate limits separate.
        Err(Failure::Unavailable) => (json!({"status": "unavailable"}), 2),
    }
}

async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    if req.method() != "GET" {
        return service::response(405, json!({"error": "Method not allowed"}), 0);
    }

    if req.uri().query() == Some("history=1") {
        return match recent_listens().await {
            Ok(value) => service::response(200, value, 45),
            Err(Failure::RateLimit(ttl)) => {
                service::response(429, json!({"error":"rate limited"}), ttl)
            }
            Err(Failure::Unavailable) => service::response(503, json!({"error":"unavailable"}), 2),
        };
    }
    let (body, ttl) = payload().await;

    let fresh = req.uri().query() == Some("live=1")
        && matches!(
            body["status"].as_str(),
            Some("playing" | "recent" | "empty")
        );
    service::response(200, body, if fresh { 0 } else { ttl })
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    if env::args().nth(1).as_deref() == Some("--local") {
        let payload = if env::args().nth(2).as_deref() == Some("--history") {
            recent_listens().await.unwrap_or(Value::Null)
        } else {
            payload().await.0
        };
        println!("{payload}");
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
        assert_eq!(song["url"], "https://open.spotify.com/track/abc");
    }

    #[test]
    fn handles_missing_metadata() {
        assert!(track(&json!({}), "playing").is_none());
    }

    #[test]
    fn web_scrobbler_track_without_a_source_link_is_displayable() {
        let row = json!({"listened_at": 1710000000, "track_metadata": {
            "track_name": "Die for You", "artist_name": "The Weeknd",
            "additional_info": {"submission_client": "Web Scrobbler", "duration": 260}
        }});
        let recent = track(&row, "recent").unwrap();
        assert_eq!(recent["title"], "Die for You");
        assert_eq!(recent["duration_ms"], 260000);
        assert!(recent["url"].is_null());
        assert!(recent["played_at"].is_string());
        let now = json!({"payload": {"playing_now": true, "listens": [row]}});
        assert_eq!(playing_track(&now).unwrap()["status"], "playing");
        assert!(playing_track(&json!({"payload": {"playing_now": true, "listens": []}})).is_none());
    }

    #[test]
    fn spotify_presence_uses_a_search_until_the_recording_is_identified() {
        let mut metadata = json!({
            "track_name":"A Thousand Years", "artist_name":"Christina Perri",
            "additional_info":{"music_service_name":"Spotify"}
        });
        assert_eq!(
            track_url(&metadata).unwrap(),
            "https://open.spotify.com/search/A%20Thousand%20Years%20Christina%20Perri"
        );
        metadata["mbid_mapping"] = json!({"url_rels":[
            {"url":"https://tidal.com/track/123"}, {"url":"https://open.spotify.com/track/abc"}
        ]});
        assert_eq!(
            track_url(&metadata).unwrap(),
            "https://open.spotify.com/track/abc"
        );
    }

    #[test]
    fn supports_source_links_and_musicbrainz_metadata() {
        assert_eq!(
            track_url(
                &json!({"additional_info": {"origin_url": "https://www.youtube.com/watch?v=abc"}})
            )
            .unwrap(),
            "https://www.youtube.com/watch?v=abc"
        );
        assert!(
            track_url(&json!({"additional_info": {"origin_url": "javascript:alert(1)"}})).is_none()
        );
        assert_eq!(
            track_url(
                &json!({"mbid_mapping": {"recording_mbid": "aafb433d-5124-45f9-93c3-e308ec853131"}})
            )
            .unwrap(),
            "https://musicbrainz.org/recording/aafb433d-5124-45f9-93c3-e308ec853131"
        );
    }

    #[test]
    fn rejects_untrusted_spotify_url() {
        let info = json!({
            "spotify_id": "https://example.org/track/abc"
        });

        assert!(spotify_url(&info).is_none());
    }
}

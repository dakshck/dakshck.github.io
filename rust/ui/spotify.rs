use super::data;
use leptos::{leptos_dom::helpers::window_event_listener_untyped, prelude::*};
use serde::{Deserialize, Serialize};
use wasm_bindgen_futures::spawn_local;

#[derive(Clone, Deserialize, Serialize, PartialEq)]
struct Listening {
    status: String,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    url: Option<String>,
    image: Option<String>,
    duration_ms: Option<u64>,
    played_at: Option<String>,
}

impl Listening {
    fn has_track(&self) -> bool {
        matches!(self.status.as_str(), "playing" | "recent" | "paused")
            && self.title.as_ref().is_some_and(|s| !s.trim().is_empty())
            && self.artist.as_ref().is_some_and(|s| !s.trim().is_empty())
    }
}

// A cached track can be shown as history, never as proof of current playback.
fn cached_track(key: &str) -> Option<Listening> {
    let storage = window().local_storage().ok()??;
    let raw = storage.get_item(key).ok()??;
    let (when, mut song): (f64, Listening) = serde_json::from_str(&raw).ok()?;
    let age = web_sys::js_sys::Date::now() - when;
    if !song.has_track() || !(0.0..604_800_000.0).contains(&age) {
        return None;
    }
    song.status = "recent".into();
    Some(song)
}
fn save_track(key: &str, song: Option<&Listening>) {
    if let Ok(Some(storage)) = window().local_storage() {
        if let Some(song) = song {
            if let Ok(data) = serde_json::to_string(&(web_sys::js_sys::Date::now(), song)) {
                let _ = storage.set_item(key, &data);
            }
        } else {
            let _ = storage.remove_item(key);
        }
    }
}

#[component]
fn Track(song: Listening, detailed: bool) -> impl IntoView {
    let playing = song.status == "playing";
    let title = song.title.unwrap_or_default();
    let artist = song.artist.unwrap_or_default();
    let album = song.album.filter(|s| !s.is_empty());
    let link = song
        .url
        .filter(|s| s.starts_with("https://"))
        .unwrap_or_else(|| {
            let query = web_sys::js_sys::encode_uri_component(&format!("{title} {artist}"));
            format!("https://open.spotify.com/search/{query}")
        });
    let image = song.image.filter(|s| {
        s.starts_with("https://i.scdn.co/") || s.starts_with("https://coverartarchive.org/")
    });
    let duration = song.duration_ms.filter(|ms| *ms > 0).map(|ms| {
        let seconds = ms / 1000;
        format!("{}:{:02}", seconds / 60, seconds % 60)
    });
    let label = if playing {
        "Now playing"
    } else {
        "Last played"
    };
    let when = song.played_at.filter(|_| !playing);
    let spotify = link.starts_with("https://open.spotify.com/");
    let search = link.starts_with("https://open.spotify.com/search/");
    let open_label = if search {
        format!("Find {title} on Spotify")
    } else if spotify {
        format!("Open {title} on Spotify")
    } else {
        format!("Open {title} by {artist}")
    };
    view! {
        <div class="song-layout presence-track" data-state=song.status>
            <div class="presence-cover" data-image=image data-title=title.clone()
                data-artist=artist.clone() data-album=album.clone() aria-hidden="true">
                <span class="presence-disc"></span>
                <img width="84" height="84" alt="" decoding="async" referrerpolicy="no-referrer"/>
            </div>
            <div class="presence-body">
                <div class="presence-heading">
                    <span class="presence-state">
                        {if playing {
                            view!{<span class="presence-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>}.into_any()
                        } else {
                            view!{<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                <circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>
                            </svg>}.into_any()
                        }}
                        {label}
                    </span>
                    {when.map(|date|view!{<time class="presence-time" datetime=date></time>})}
                </div>
                <strong class="presence-title">{title}</strong>
                {if detailed {
                    view!{<dl class="track-facts">
                        <div><dt>"Artist"</dt><dd>{artist}</dd></div>
                        {album.map(|name|view!{<div><dt>"Album"</dt><dd>{name}</dd></div>})}
                        {duration.clone().map(|length|view!{<div><dt>"Length"</dt><dd>{length}</dd></div>})}
                    </dl>}.into_any()
                } else {
                    view!{<p class="presence-byline">{artist}{album.map(|name|view!{<span>" · "{name}</span>})}</p>}.into_any()
                }}
            </div>
            <div class="presence-actions">
                {duration.filter(|_| !detailed).map(|length| view!{<span class="presence-duration">{length}</span>})}
                <a class="presence-open" href=link aria-label=open_label.clone() data-tip=open_label rel="noreferrer" target="_blank">
                    {detailed.then(||view!{<span>{if search {"Find track"} else {"Open track"}}</span>})}
                    {(spotify && !detailed).then(||view!{
                        <svg class="service-icon" width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
                            <circle cx="12" cy="12" r="11"/>
                            <path fill="none" stroke="var(--background)" stroke-linecap="round" stroke-width="1.8" d="M5.2 8.8c4.3-1.3 9.4-1 13.7 1.1M6 12.3c3.8-1.1 8.1-.7 11.7 1M6.8 15.7c3.1-.8 6.6-.5 9.6.9"/>
                        </svg>
                    })}
                    <svg class="open-arrow" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M6 6h12v12"/></svg>
                </a>
            </div>
        </div>
    }
}

#[component]
pub fn Spotify() -> impl IntoView {
    let detailed = document()
        .query_selector(".personal-listening #spotify-app")
        .ok()
        .flatten()
        .is_some();
    let webhook = document()
        .get_element_by_id("spotify-app")
        .and_then(|el| el.get_attribute("data-webhook"))
        .is_some_and(|mode| mode == "on");
    let listener_name = document()
        .get_element_by_id("spotify-app")
        .and_then(|el| el.get_attribute("data-listener"))
        .unwrap_or_default();
    let key = format!("dakshck:last-listen:{listener_name}");
    let track = RwSignal::new(cached_track(&key));
    let cache_key = StoredValue::new(key);
    let message = RwSignal::new(None::<&'static str>);
    let pending = RwSignal::new(false);
    let queued = RwSignal::new(false);

    // The mounted card owns the last successful result. A refresh never resets it.
    let refresh = move |live: bool| {
        if pending.get_untracked() {
            if live {
                queued.set(true);
            }
            return;
        }
        pending.set(true);
        spawn_local(async move {
            let mut fresh = live;
            loop {
                let path = if fresh {
                    "/api/spotify/?live=1"
                } else {
                    "/api/spotify/"
                };
                let direct = if webhook {
                    data::<Listening>("/api/playback/")
                        .await
                        .filter(Listening::has_track)
                } else {
                    None
                };
                let result = match direct {
                    Some(song) => Some(song),
                    None => data::<Listening>(path).await,
                };
                if track.is_disposed() {
                    return;
                }
                // A push during an in-flight request supersedes its older result.
                if queued.get_untracked() {
                    queued.set(false);
                    fresh = true;
                    continue;
                }
                if result.as_ref().is_some_and(|song| song.status == "empty") {
                    message.set(Some("No recent listens."));
                    cache_key.with_value(|key| save_track(key, None));
                    if track.with_untracked(Option::is_some) {
                        track.set(None);
                    }
                } else if let Some(song) = result.filter(Listening::has_track) {
                    if track.with_untracked(|prev| prev.as_ref() != Some(&song)) {
                        cache_key.with_value(|key| save_track(key, Some(&song)));
                        track.set(Some(song));
                    }
                } else if track.with_untracked(Option::is_none) {
                    message.set(Some("Listening history is offline."));
                } else if track
                    .with_untracked(|prev| prev.as_ref().is_some_and(|s| s.status == "playing"))
                {
                    track.update(|prev| {
                        if let Some(last) = prev {
                            last.status = "recent".into();
                        }
                    });
                }
                pending.set(false);
                break;
            }
        });
    };
    let listener = window_event_listener_untyped("spotify-refresh", move |_| refresh(false));
    let push = window_event_listener_untyped("spotify-live", move |_| refresh(true));
    on_cleanup(move || {
        listener.remove();
        push.remove();
    });
    refresh(false);
    view! {
        {move || match track.get() {
            Some(song) => view!{<Track song=song detailed=detailed/>}.into_any(),
            None => view!{
                <div class="song-layout presence-placeholder">
                    <span class="presence-disc" aria-hidden="true"></span>
                    {move || if let Some(text) = message.get() {
                        view!{<p class="presence-message">{text}</p>}.into_any()
                    } else {
                        view!{<span class="presence-lines" aria-hidden="true"></span>}.into_any()
                    }}
                </div>
            }.into_any()
        }}
    }
}

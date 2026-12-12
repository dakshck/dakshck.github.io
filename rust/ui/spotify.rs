use super::data;
use leptos::{leptos_dom::helpers::window_event_listener_untyped, prelude::*};
use serde::Deserialize;

#[derive(Clone, Deserialize)]
struct Listening {
    status: String,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    url: Option<String>,
    image: Option<String>,
    duration_ms: Option<u64>,
    progress_ms: Option<u64>,
    observed_at: Option<i64>,
    played_at: Option<String>,
}

fn clock(ms: u64) -> String {
    let seconds = ms / 1000;
    format!("{}:{:02}", seconds / 60, seconds % 60)
}

#[component]
fn Empty(message: &'static str) -> impl IntoView {
    view! {<div class="song-layout presence-empty">
      <span class="presence-disc" aria-hidden="true"><i></i></span>
      <div><span class="presence-label">"ListenBrainz"</span><p class="presence-message">{message}</p></div>
    </div>}
}

fn card(song: Option<Listening>) -> AnyView {
    let Some(song) = song else {
        return view! {<Empty message="Listening activity is unavailable."/>}.into_any();
    };
    let playing = song.status == "playing";
    let label = match song.status.as_str() {
        "playing" => "Now playing",
        "recent" => "Last listened",
        "paused" => "Paused",
        "empty" => return view! {<Empty message="No recent tracks to share."/>}.into_any(),
        "rate-limited" => {
            return view! {<Empty message="ListenBrainz is busy. Check back soon."/>}.into_any();
        }
        _ => return view! {<Empty message="Listening activity is unavailable."/>}.into_any(),
    };
    let url = song.url.filter(|s| s.starts_with("https://"));
    let image = song.image.filter(|s| {
        s.starts_with("https://i.scdn.co/") || s.starts_with("https://coverartarchive.org/")
    });
    let image_failed = RwSignal::new(false);
    let timeline = song
        .duration_ms
        .filter(|d| *d > 0 && playing)
        .zip(song.progress_ms)
        .zip(song.observed_at);
    let played_at = song.played_at.filter(|_| song.status == "recent");
    view!{
      <div class="song-layout presence-track" data-state=song.status>
        <div class="presence-cover">{if let Some(src)=image{
            view!{<Show when=move||!image_failed.get() fallback=||view!{<span class="presence-disc" aria-hidden="true"><i></i></span>}>
              <img src=src.clone() alt="" width="72" height="72" on:error=move|_|image_failed.set(true)/>
            </Show>}.into_any()
        } else { view!{<span class="presence-disc" aria-hidden="true"><i></i></span>}.into_any() }}</div>
        <div class="presence-body"><div class="presence-heading">
          <span class="presence-label">"ListenBrainz"
            {playing.then(|| view!{<span class="presence-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>})}
          </span>
          <span class="presence-state"><span class="presence-dot" aria-hidden="true"></span>{label}</span></div>
          {if let Some(url)=url {
              view!{<a class="presence-title" href=url rel="noreferrer">{song.title.unwrap_or_default()}<span aria-hidden="true">" ↗"</span></a>}.into_any()
          } else {
              view!{<span class="presence-title">{song.title.unwrap_or_default()}</span>}.into_any()
          }}
          <p class="presence-byline">{song.artist.unwrap_or_default()}{song.album.filter(|s|!s.is_empty()).map(|album|view!{<span>" · "{album}</span>})}</p>
          {timeline.map(|((duration,position),observed)| {
            let position=position.min(duration);
            view!{<div class="presence-timeline" data-position=position data-observed=observed data-duration=duration>
            <span class="presence-elapsed">{clock(position)}</span><progress aria-label="Track progress" max=duration value=position></progress><span>{clock(duration)}</span></div>}
          })}
          {played_at.map(|date|view!{<time class="presence-time" datetime=date.clone()>{date.split('T').next().unwrap_or("").to_owned()}</time>})}
        </div>
      </div>
    }.into_any()
}

#[component]
pub fn Spotify() -> impl IntoView {
    let resource = LocalResource::new(|| data::<Listening>("/api/spotify"));
    let listener = window_event_listener_untyped("spotify-refresh", move |_| resource.refetch());
    on_cleanup(move || listener.remove());
    view! {<Suspense fallback=||view!{<Empty message="Checking listening activity…"/>}>
       {move||resource.get().map(card)}
    </Suspense>}
}

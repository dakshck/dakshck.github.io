use dakshck::{Calendar, INITIAL_BYTE, calendar, describe};
use leptos::prelude::*;
use serde::Deserialize;
use std::cell::RefCell;
use wasm_bindgen::{JsCast, closure::Closure};
use web_sys::{Event, HtmlElement};

#[component]
fn ByteExplorer() -> impl IntoView {
    let value = RwSignal::new(INITIAL_BYTE);
    let exposed = RwSignal::new(false);
    let taps = RwSignal::new(0u8);
    let bits=(0..8).rev().map(move|bit|{
  let weight=1u8<<bit;
  view!{<div class="bit-column"><button type="button" class="bit" aria-label=format!("Bit {bit}, value {weight}") aria-pressed=move||(value.get()&weight!=0).to_string() on:click=move|_|value.update(|n|*n^=weight)>{move||u8::from(value.get()&weight!=0)}</button><span class="bit-weight" aria-hidden="true">{weight}</span></div>}
 }).collect_view();
    let apply = move |s: String| {
        if let Ok(n) = s.parse::<i32>() {
            value.set(n.clamp(0, 255) as u8)
        }
    };
    view! {<section class="byte-explorer" aria-labelledby="byte-heading"><div class="byte-heading-row"><div><span class="eyebrow">"A little experiment"</span><h2 id="byte-heading">"Eight bits. One byte."</h2></div>
    <button class="icon-button" aria-label="Reset byte to 12" title="Reset to 12" on:click=move|_|{value.set(INITIAL_BYTE);taps.set(0);exposed.set(false)}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 4v5h5M3 9a9 9 0 1 1 0 6"/></svg></button></div>
    <p class="byte-intro">"Small switches. A whole language underneath. Flip a bit to see it."</p>
    <div class="bit-grid" role="group" aria-label="Eight bits, most significant first">{bits}</div>
    <div class="byte-readouts"><div class="byte-readout"><label for="byte-decimal">"Decimal"</label><div class="decimal-stepper"><input id="byte-decimal" type="number" min="0" max="255" inputmode="numeric" aria-label="Decimal byte value" prop:value=move||value.get().to_string() on:input=move|ev|apply(event_target_value(&ev)) on:change=move|ev|{let el=event_target::<web_sys::HtmlInputElement>(&ev);el.set_value(&value.get_untracked().to_string());}/>
    <div class="decimal-arrows"><button aria-label="Increase decimal value" disabled=move||value.get()==255 on:click=move|_|value.update(|n|*n=n.saturating_add(1))><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="m4 10 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.7"/></svg></button>
    <button aria-label="Decrease decimal value" disabled=move||value.get()==0 on:click=move|_|value.update(|n|*n=n.saturating_sub(1))><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.7"/></svg></button></div></div></div>
    <div class="byte-readout"><span>"Hexadecimal"</span><output>{move||describe(value.get()).0}</output></div>
    <div class="byte-readout"><span>"ASCII"</span><output class="ascii-word">{move||describe(value.get()).1}</output></div></div>
    <div class="byte-range"><span>"0"</span><input aria-label="Unsigned byte slider" type="range" min="0" max="255" prop:value=move||value.get().to_string() on:input=move|ev|apply(event_target_value(&ev)) /><span>"255"</span></div>
    <div class="byte-bottom"><p class="byte-equation" aria-live="polite">{move||describe(value.get()).2}</p><button class="byte-capacity" on:click=move|_|{taps.update(|n|*n=(*n+1)%3);if taps.get_untracked()==0{exposed.update(|v|*v = !*v)}}>"256 possible values"</button></div>
    <Show when=move||exposed.get()><code class="byte-trace">"01001001 00100111 01110110 01100101 00100000 01100001 01101100 01110111 01100001 01111001 01110011 00100000 01101100 01101001 01101011 01100101 01100100 00100000 01111001 01101111 01110101 00100000 01101010 01100001 01100111 01100111 01110101"</code></Show></section>}
}

#[component]
fn Archive() -> impl IntoView {
    let params =
        web_sys::UrlSearchParams::new_with_str(&window().location().search().unwrap_or_default())
            .unwrap();
    let query = RwSignal::new(params.get("q").unwrap_or_default());
    let category = RwSignal::new(match params.get("category").as_deref() {
        Some("Web") => "Web",
        Some("CLI & systems") => "CLI & systems",
        _ => "All projects",
    });
    let count = RwSignal::new(0);
    Effect::new(move |_| {
        let q = query.get().trim().to_lowercase();
        let cat = category.get();
        let mut total = 0;
        if let Ok(rows) = document().query_selector_all("#project-results article") {
            for i in 0..rows.length() {
                if let Some(row) = rows.item(i).and_then(|n| n.dyn_into::<HtmlElement>().ok()) {
                    let show = (cat == "All projects"
                        || row.get_attribute("data-category").as_deref() == Some(cat))
                        && row
                            .text_content()
                            .unwrap_or_default()
                            .to_lowercase()
                            .contains(&q);
                    row.set_hidden(!show);
                    total += usize::from(show);
                }
            }
        }
        count.set(total);
        let params = web_sys::UrlSearchParams::new().unwrap();
        if !query.get().is_empty() {
            params.set("q", &query.get());
        }
        if cat != "All projects" {
            params.set("category", cat);
        }
        let search = String::from(params.to_string());
        let path = if search.is_empty() {
            "/projects/".to_owned()
        } else {
            format!("/projects/?{search}")
        };
        if let Ok(history) = window().history() {
            history
                .replace_state_with_url(&wasm_bindgen::JsValue::NULL, "", Some(&path))
                .ok();
        }
    });
    view! {<div class="archive-controls"><label class="search-field"><input aria-label="Search projects" type="search" placeholder="Find a project, language, or idea…" prop:value=move||query.get() on:input=move|e|query.set(event_target_value(&e))/>
    <Show when=move||!query.get().is_empty()><button aria-label="Clear search" on:click=move|_|query.set(String::new())>"×"</button></Show></label>
    <div class="archive-tabs" role="tablist" aria-label="Project categories">{["All projects","CLI & systems","Web"].into_iter().enumerate().map(move|(i,cat)|view!{<button id=format!("category-{i}") role="tab" aria-controls="project-results" tabindex=move||if category.get()==cat{0}else{-1} aria-selected=move||(category.get()==cat).to_string() on:click=move|_|category.set(cat)>{cat}</button>}).collect_view()}</div>
    <p class="filter-count" aria-live="polite">{move||match count.get(){0=>"No projects match.".into(),1=>"1 project".into(),n=>format!("{n} projects")}}</p>
    <Show when=move||count.get()==0><button class="button subtle" on:click=move|_|{query.set(String::new());category.set("All projects");}>"Clear filters"</button></Show></div>}
}

mod spotify;
use spotify::Spotify;
async fn data<T: serde::de::DeserializeOwned>(url: &str) -> Option<T> {
    let r = gloo_net::http::Request::get(url).send().await.ok()?;
    if !r.ok() {
        return None;
    }
    serde_json::from_str(&r.text().await.ok()?).ok()
}
#[derive(Deserialize)]
struct Feed {
    calendar: Calendar,
    source: String,
}
thread_local! {static MOUNTS:RefCell<Vec<Box<dyn FnOnce()>>>=RefCell::new(Vec::new());}
fn mount(host: HtmlElement, render: impl FnOnce() -> AnyView + 'static) {
    host.set_inner_html("");
    let handle = leptos::mount::mount_to(host, render);
    MOUNTS.with_borrow_mut(|v| v.push(Box::new(move || drop(handle))));
}
fn activate(host: HtmlElement) {
    match host.id().as_str() {
        "byte-app" => mount(host, || view! {<ByteExplorer/>}.into_any()),
        "archive-app" => mount(host, || view! {<Archive/>}.into_any()),
        "spotify-app" => mount(host, || view! {<Spotify/>}.into_any()),
        "calendar-app" => {
            host.set_attribute("aria-busy", "true").ok();
            wasm_bindgen_futures::spawn_local(async move {
                let result = data::<Feed>("/api/contributions").await;
                if !host.is_connected() {
                    return;
                }
                if let Some(feed) = result {
                    if feed.source == "GitHub" {
                        host.set_inner_html(&calendar::render(&feed.calendar, "GitHub"));
                    }
                } else if let Ok(Some(caption)) = host.query_selector(".calendar-caption span") {
                    let label = caption.text_content().unwrap_or_default();
                    caption.set_text_content(Some(&format!("{label} · offline")));
                }
                host.remove_attribute("aria-busy").ok();
                host.dispatch_event(&Event::new("calendar-ready").unwrap())
                    .ok();
            });
        }
        _ => {}
    }
}
pub fn start() {
    std::panic::set_hook(Box::new(|info| leptos::logging::error!("{}", info)));
    let on_mount = Closure::<dyn Fn(Event)>::new(|e: Event| {
        if let Some(el) = e.target().and_then(|n| n.dyn_into().ok()) {
            activate(el)
        }
    });
    document()
        .add_event_listener_with_callback("portfolio-mount", on_mount.as_ref().unchecked_ref())
        .unwrap();
    on_mount.forget();
    let leave = Closure::<dyn Fn(Event)>::new(|_| {
        MOUNTS.with_borrow_mut(|items| {
            for dispose in items.drain(..) {
                dispose()
            }
        })
    });
    document()
        .add_event_listener_with_callback("portfolio-leave", leave.as_ref().unchecked_ref())
        .unwrap();
    leave.forget();
    document()
        .document_element()
        .unwrap()
        .set_attribute("data-wasm", "ready")
        .unwrap();
    document()
        .dispatch_event(&Event::new("portfolio-ready").unwrap())
        .unwrap();
}

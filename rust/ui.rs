use dakshck::repositories::{self, Repositories};
use dakshck::{Calendar, INITIAL_BYTE, calendar, describe};
use leptos::{leptos_dom::helpers::window_event_listener_untyped, prelude::*};
use serde::Deserialize;
use std::cell::RefCell;
use wasm_bindgen::{JsCast, closure::Closure};
use web_sys::{Event, HtmlElement};

#[component]
fn ByteExplorer() -> impl IntoView {
    let value = RwSignal::new(INITIAL_BYTE);
    let exposed = RwSignal::new(false);
    let step = RwSignal::new(0usize);
    let reset_secret = move || {
        step.set(0);
        exposed.set(false);
    };
    let bits = (0..8)
        .rev()
        .map(move |bit| {
            let weight = 1u8 << bit;
            let toggle = move |_| {
                const SEQUENCE: [u8; 4] = [8, 4, 4, 8];
                let index = step.get_untracked();
                let matched = (index > 0 || value.get_untracked() == INITIAL_BYTE)
                    && weight == SEQUENCE[index];
                value.update(|n| *n ^= weight);
                let complete = matched && index + 1 == SEQUENCE.len();
                exposed.set(complete);
                step.set(if matched && !complete { index + 1 } else { 0 });
            };
            view! {
                <div class="bit-column">
                    <button type="button" class="bit"
                        aria-label=format!("Bit {bit}, value {weight}")
                        aria-pressed=move || (value.get() & weight != 0).to_string()
                        on:click=toggle>
                        {move || u8::from(value.get() & weight != 0)}
                    </button>
                    <span class="bit-weight">{weight}</span>
                </div>
            }
        })
        .collect_view();
    let apply = move |s: String| {
        reset_secret();
        if let Ok(n) = s.parse::<i32>() {
            value.set(n.clamp(0, 255) as u8)
        }
    };
    view! {<section class="byte-explorer" aria-labelledby="byte-heading"><div class="byte-heading-row"><div><span class="eyebrow">"A little experiment"</span><h2 id="byte-heading">"Eight bits. One byte."</h2></div>
    <button class="icon-button" aria-label="Reset byte to 12" data-tip="Reset to 12" on:click=move|_|{value.set(INITIAL_BYTE);reset_secret()}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 4v5h5M3 9a9 9 0 1 1 0 6"/></svg></button></div>
    <p class="byte-intro">"Small switches. A whole language underneath. Flip a bit to see it."</p>
    <div class="bit-grid" role="group" aria-label="Eight bits, most significant first">{bits}</div>
    <div class="byte-readouts"><div class="byte-readout"><label for="byte-decimal">"Decimal"</label><div class="decimal-stepper"><input id="byte-decimal" type="number" min="0" max="255" inputmode="numeric" aria-label="Decimal byte value" prop:value=move||value.get().to_string() on:input=move|ev|apply(event_target_value(&ev)) on:change=move|ev|{let el=event_target::<web_sys::HtmlInputElement>(&ev);el.set_value(&value.get_untracked().to_string());}/>
    <div class="decimal-arrows"><button aria-label="Increase decimal value" data-tip="Increase by one" disabled=move||value.get()==255 on:click=move|_|{reset_secret();value.update(|n|*n=n.saturating_add(1))}><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="m4 10 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.7"/></svg></button>
    <button aria-label="Decrease decimal value" data-tip="Decrease by one" disabled=move||value.get()==0 on:click=move|_|{reset_secret();value.update(|n|*n=n.saturating_sub(1))}><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.7"/></svg></button></div></div></div>
    <div class="byte-readout"><span>"Hexadecimal"</span><output>{move||describe(value.get()).0}</output></div>
    <div class="byte-readout"><span>"ASCII"</span><output class="ascii-word">{move||describe(value.get()).1}</output></div></div>
    <div class="byte-range"><span>"0"</span><input aria-label="Unsigned byte slider" type="range" min="0" max="255" prop:value=move||value.get().to_string() on:input=move|ev|apply(event_target_value(&ev)) /><span>"255"</span></div>
    <div class="byte-bottom"><p class="byte-equation" aria-live="polite">{move||describe(value.get()).2}</p><span class="byte-capacity">"256 possible values"</span></div>
    <Show when=move || exposed.get()>
        <div class="byte-bloom" role="status" data-nosnippet="">
            <svg aria-hidden="true" viewBox="0 0 58 92" width="48" height="78" fill="none" stroke-linecap="round">
                <path class="stem" d="M22 89Q32 47 32 10M24 80Q19 55 9 36M25 79Q34 55 49 32"/>
                <path class="leaves" d="M25 78Q9 72 6 57Q18 62 25 78M26 72Q46 58 49 52Q45 66 26 72M28 56Q23 48 24 39Q30 45 28 56"/>
                {[(32, 7, 6), (8, 32, -23), (51, 27, 27)].into_iter().map(|(x,y,angle)| view!{
                    <g transform=format!("translate({x} {y}) rotate({angle})")>
                        <ellipse cx="0" cy="1" rx="2.4" ry="4.8"/>
                        {(0..5).map(|i|view!{
                            <g transform=format!("translate(0 {})", 6+i*5)>
                                <ellipse cx="-2.5" rx="2.25" ry="4.4" transform="rotate(-32 -2.5 0)"/>
                                <ellipse cx="2.5" rx="2.25" ry="4.4" transform="rotate(32 2.5 0)"/>
                            </g>
                        }).collect_view()}
                    </g>
                }).collect_view()}
            </svg>
            <code class="byte-trace">"01001001 00100111 01110110 01100101 00100000 01100001 01101100 01110111 01100001 01111001 01110011 00100000 01101100 01101001 01101011 01100101 01100100 00100000 01111001 01101111 01110101 00100000 01101010 01100001 01100111 01100111 01110101"</code>
        </div>
    </Show></section>}
}

#[component]
fn Archive() -> impl IntoView {
    let params =
        web_sys::UrlSearchParams::new_with_str(&window().location().search().unwrap_or_default())
            .unwrap();
    let query = RwSignal::new(params.get("q").unwrap_or_default());
    let category = RwSignal::new(match params.get("category").as_deref() {
        Some("Other") => "Other",
        Some("Web") => "Web",
        Some("CLI & systems") => "CLI & systems",
        _ => "All projects",
    });
    let count = RwSignal::new(0);
    let revision = RwSignal::new(0u32);
    let listener =
        window_event_listener_untyped("projects-ready", move |_| revision.update(|n| *n += 1));
    on_cleanup(move || listener.remove());
    let available = Memo::new(move |_| {
        revision.track();
        ["All projects", "CLI & systems", "Web", "Other"]
            .into_iter()
            .filter(|cat| {
                *cat == "All projects"
                    || document()
                        .query_selector(&format!(
                            r#"#project-results article[data-category="{cat}"]"#
                        ))
                        .ok()
                        .flatten()
                        .is_some()
            })
            .collect::<Vec<_>>()
    });
    let selected = Memo::new(move |_| {
        let requested = category.get();
        if available.with(|choices| choices.contains(&requested)) {
            requested
        } else {
            "All projects"
        }
    });
    Effect::new(move |_| {
        revision.track();
        let q = query.get().trim().to_lowercase();
        let cat = selected.get();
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
    <div class="archive-tabs" role="tablist" aria-label="Project categories">{move||available.get().into_iter().enumerate().map(move|(i,cat)|view!{<button id=format!("category-{i}") role="tab" aria-controls="project-results" tabindex=move||if selected.get()==cat{0}else{-1} aria-selected=move||(selected.get()==cat).to_string() on:click=move|_|category.set(cat)>{cat}</button>}).collect_view()}</div>
    <div class="project-summary"><p class="filter-count" aria-live="polite">{move||match count.get(){0=>"No projects match.".into(),1=>"1 project".into(),n=>format!("{n} projects")}}</p>
    <Show when=move||count.get()==0><button class="filter-reset" on:click=move|_|{query.set(String::new());category.set("All projects");}>"Clear filters"</button></Show></div></div>}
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
        "repos-app" => {
            if host.has_attribute("aria-busy") {
                return;
            }
            host.set_attribute("aria-busy", "true").ok();
            let all = host.closest("#github").ok().flatten().is_none();
            wasm_bindgen_futures::spawn_local(async move {
                if let Some(list) = data::<Repositories>("/api/repositories/").await
                    && host.is_connected()
                    && !host.contains(document().active_element().as_deref())
                {
                    let markup = repositories::render(&list, all, true);
                    if host.inner_html() != markup {
                        host.set_inner_html(&markup);
                    }
                }
                host.remove_attribute("aria-busy").ok();
            });
        }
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

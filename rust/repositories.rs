use crate::escape;
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
pub struct Repository {
    pub name: String,
    pub language: Option<String>,
    pub committed: String,
}
#[derive(Deserialize, Serialize)]
pub struct Repositories {
    pub captured: String,
    pub items: Vec<Repository>,
}

fn display_date(s: &str) -> String {
    let months = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    let Some([year, month, day]) = s.get(..10).and_then(|date| {
        let mut parts = date.split('-');
        Some([parts.next()?, parts.next()?, parts.next()?])
    }) else {
        return String::new();
    };
    let index = month.parse::<usize>().unwrap_or_default();
    let name = months.get(index.wrapping_sub(1)).unwrap_or(&"");
    format!(
        "{name} {}, {}",
        escape(day.trim_start_matches('0')),
        escape(year)
    )
}

pub fn render(repos: &Repositories, all: bool, live: bool) -> String {
    let mut html = String::from(r#"<div class="activity-list">"#);
    for item in repos
        .items
        .iter()
        .take(if all { repos.items.len() } else { 3 })
    {
        let name = escape(&item.name);
        let lang = escape(item.language.as_deref().unwrap_or("Repository"));
        let date = escape(&item.committed);
        let label = display_date(&item.committed);
        html.push_str(&format!(r#"<a class="activity-row" href="https://github.com/dakshck/{name}"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M3 12h6m6 0h6"/></svg><span class="activity-name">{name}</span><span class="activity-language">{lang}</span><time datetime="{date}">{label}</time></a>"#));
    }
    let caption = if live {
        "Latest commits".to_owned()
    } else {
        format!("Snapshot · {}", display_date(&repos.captured))
    };
    let link = if all {
        r#"<a href="https://github.com/dakshck?tab=repositories">View on GitHub ↗</a>"#
    } else {
        r#"<a href="/projects/repos/">All repositories →</a>"#
    };
    html.push_str(&format!(
        r#"</div><p class="snapshot-caption">{caption}{link}</p>"#
    ));
    html
}

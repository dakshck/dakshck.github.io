use dakshck::repositories::{self, Repositories};
use dakshck::{Calendar, calendar, escape};
use pulldown_cmark::{Parser, html};
use serde::Deserialize;
use serde_json::json;
use std::{
    env,
    error::Error,
    fs,
    path::{Path, PathBuf},
};
type Result<T> = std::result::Result<T, Box<dyn Error>>;
#[derive(Deserialize)]
struct Route {
    route: String,
    slug: String,
    title: String,
    description: String,
}
#[derive(Deserialize)]
struct Note {
    title: String,
    description: String,
    date: String,
}
fn read(p: impl AsRef<Path>) -> Result<String> {
    Ok(fs::read_to_string(p)?.replace("\r\n", "\n"))
}
fn put(p: impl AsRef<Path>, body: &str) -> Result<()> {
    let p = p.as_ref();
    fs::create_dir_all(p.parent().ok_or("missing parent")?)?;
    fs::write(p, body)?;
    Ok(())
}
fn permission_picker() -> String {
    let mut html = String::new();
    for (who, default) in [("Owner", 6), ("Group", 4), ("Others", 4)] {
        html.push_str(&format!("<label>{who}<select>"));
        for digit in 0..8 {
            let read = if digit & 4 != 0 { 'r' } else { '-' };
            let write = if digit & 2 != 0 { 'w' } else { '-' };
            let exec = if digit & 1 != 0 { 'x' } else { '-' };
            let selected = if digit == default { " selected" } else { "" };
            html.push_str(&format!("<option value='{digit}'{selected}>{digit} · {read}{write}{exec}</option>"));
        }
        html.push_str("</select></label>");
    }
    html
}

fn notes() -> Result<Vec<(Route, String)>> {
    let mut notes = Vec::new();
    for item in fs::read_dir("content/notes")? {
        let path = item?.path();
        if path.extension().and_then(|s| s.to_str()) != Some("md") || path.ends_with("README.md") {
            continue;
        }
        let slug = path
            .file_stem()
            .and_then(|s| s.to_str())
            .ok_or("invalid slug")?
            .to_owned();
        if !slug
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        {
            return Err("invalid note filename".into());
        }
        let text = read(path)?;
        let (meta, markdown) = text
            .strip_prefix("---\n")
            .and_then(|t| t.split_once("\n---\n"))
            .ok_or("missing frontmatter")?;
        let fields: serde_yaml::Value = serde_yaml::from_str(meta)?;
        if fields["published"].as_bool() != Some(true) {
            continue;
        }
        let note: Note = serde_yaml::from_value(fields)?;
        let mut raw = String::new();
        html::push_html(&mut raw, Parser::new(markdown));
        let body = format!(
            "<article class=\"page-intro note-prose\"><a href=\"/notes/\">Notes</a><h1>{}</h1><time>{}</time>{}</article>",
            escape(&note.title),
            escape(&note.date),
            ammonia::clean(&raw)
        );
        notes.push((
            note.date,
            Route {
                route: format!("/notes/{slug}/"),
                slug,
                title: note.title,
                description: note.description,
            },
            body,
        ));
    }
    notes.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(notes.into_iter().map(|(_, r, b)| (r, b)).collect())
}
fn structured_data(base: &str, page: &Route) -> String {
    let home = format!("{base}/");
    let url = format!("{base}{}", page.route);
    let author = format!("{home}#daksh");
    let site = format!("{home}#website");
    let mut current = json!({
        "@type": match page.route.as_str() {
            "/about/" => "ProfilePage",
            "/projects/" | "/projects/repos/" | "/reads/" | "/notes/" => "CollectionPage",
            _ => "WebPage",
        },
        "@id": format!("{url}#page"), "url": url,
        "name": page.title, "description": page.description,
        "isPartOf": {"@id": site}, "author": {"@id": author},
        "inLanguage": "en"
    });
    if matches!(page.route.as_str(), "/" | "/about/") {
        current["mainEntity"] = json!({"@id": author});
    }
    if page.route.starts_with("/projects/") && page.route != "/projects/" {
        current["breadcrumb"] = json!({
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Home", "item": home},
                {"@type": "ListItem", "position": 2, "name": "Projects", "item": format!("{home}projects/")},
                {"@type": "ListItem", "position": 3, "name": page.title.split(" — ").next(), "item": url}
            ]
        });
    }
    let graph = json!({
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebSite", "@id": site, "url": home, "name": "dakshck",
                "alternateName": "Daksh Chordiya", "publisher": {"@id": author}
            },
            {
                "@type": "Person", "@id": author, "url": home,
                "name": "Daksh Chordiya", "alternateName": "dakshck",
                "image": format!("{home}images/daksh.webp"),
                "sameAs": [
                    "https://github.com/dakshck", "https://x.com/dakshck_/",
                    "https://www.instagram.com/daksh.ck/", "https://medium.com/@dakshck"
                ]
            },
            current
        ]
    });
    // Note titles can contain HTML. Never allow them to end the script tag.
    let payload = graph.to_string().replace('<', "\\u003c");
    format!(r#"<script type="application/ld+json">{payload}</script>"#)
}

fn main() -> Result<()> {
    let routes: Vec<Route> = serde_json::from_str(&read("content/routes.json")?)?;
    let cal: Calendar = serde_json::from_str(&read("content/calendar.json")?)?;
    let repos: Repositories = serde_json::from_str(&read("content/repositories.json")?)?;
    let year = env::var("BUILD_YEAR").unwrap_or_else(|_| cal.captured[..4].to_string());
    let mut header = read("content/header.html")?;
    let footer = read("content/footer.html")?.replace("{{YEAR}}", &year);
    put(
        "dist/write/index.html",
        &read("content/write.html")?.replace("{{YEAR}}", &year),
    )?;
    let music = read("content/music.html")?;
    let bundle = read(".trunk/index.html")?;
    // Trunk emits a module initializer and optional preloads. The bootstrap belongs in every route.
    let head = bundle
        .split_once("<head>")
        .ok_or("missing Trunk head")?
        .1
        .split_once("</head>")
        .ok_or("missing Trunk head end")?
        .0;
    let initializer = head
        .split_once("<script type=\"module\">")
        .and_then(|(_, script)| script.split_once("</script>"))
        .map(|(script, _)| script)
        .ok_or("missing Trunk module initializer")?;
    put("dist/islands.js", initializer)?;
    let bootstrap = r#"<noscript><style>@media(max-width:540px){.desktop-nav{display:flex;flex-wrap:wrap}.header-inner{height:auto;flex-wrap:wrap}.header-tools{display:none}}.music-control,.motion-toggle,.hero-social,.search-trigger,.theme-button{display:none}</style></noscript>"#;
    let origin = env::var("SITE_URL")
        .ok()
        .filter(|s| !s.is_empty())
        .or_else(|| {
            env::var("VERCEL_PROJECT_PRODUCTION_URL")
                .ok()
                .map(|s| format!("https://{s}"))
        })
        .unwrap_or_else(|| "https://dakshck.vercel.app".into());
    let base = origin.trim_end_matches('/');
    let parsed = reqwest::Url::parse(base)?;
    if parsed.origin().ascii_serialization() != base
        || !(parsed.scheme() == "https" || parsed.host_str() == Some("localhost"))
    {
        return Err("SITE_URL must be an absolute HTTPS origin".into());
    }
    let preview = env::var("VERCEL_ENV").as_deref() == Ok("preview");
    let mut pages = Vec::new();
    let listener = env::var("LISTENBRAINZ_USERNAME").unwrap_or_else(|_| "dakshck".into());
    let webhook = env::var("SCROBBLER_WEBHOOK_SECRET").is_ok_and(|key| key.len() >= 32);
    let hours = (0..24)
        .map(|hour| {
            if (17..21).contains(&hour) {
                r#"<i class="contact-hour"></i>"#
            } else {
                "<i></i>"
            }
        })
        .collect::<String>();
    let recent = &cal.days[cal.days.len().saturating_sub(30)..];
    let peak = recent.iter().map(|day| day.count).max().unwrap_or(1).max(1);
    let ring = recent.iter().enumerate().map(|(i, day)| {
        let angle = i as i32 * 12 - 89;
        let stroke = if day.count == 0 {String::new()} else {
            let opacity = 0.42+0.58*f64::from(day.count)/f64::from(peak);
            format!(r#" style="stroke:var(--foreground);opacity:{opacity:.2}""#)
        };
        format!(r#"<circle cx="42" cy="42" r="40" transform="rotate({angle} 42 42)"{stroke}></circle>"#)
    }).collect::<String>();
    let setup: serde_json::Value = serde_json::from_str(&read("content/setup.json")?)?;
    let mut setup_html = String::new();
    for key in ["gear", "software"] {
        if let Some(lines) = setup[key].as_str() {
            let mut groups = Vec::new();
            let mut label = key;
            let mut items = String::new();
            for line in lines.lines().filter(|line| !line.trim().is_empty()) {
                if key == "software"
                    && let Some(heading) = line
                        .strip_prefix("# ")
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                {
                    groups.push((label, std::mem::take(&mut items)));
                    label = heading;
                    continue;
                }
                items.push_str(&match line.split_once(" · ") {
                    Some((name, detail)) => {
                        format!("<li>{}<small>{}</small></li>", escape(name), escape(detail))
                    }
                    None => format!("<li>{}</li>", escape(line)),
                });
            }
            groups.push((label, items));
            for (label, items) in groups.into_iter().filter(|(_, items)| !items.is_empty()) {
                setup_html.push_str(&format!(
                    r#"<div class="setup-{key}"><dt>{}</dt><dd><ul>{items}</ul></dd></div>"#,
                    escape(label)
                ));
            }
        }
    }
    let permissions = permission_picker();
    for r in routes {
        let body = read(format!("content/pages/{}.html", r.slug))?
            .replace(
                "{{REPOSITORIES}}",
                &repositories::render(&repos, r.route == "/projects/repos/", false),
            )
            .replace("{{SETUP}}", &setup_html)
            .replace("{{PERMISSIONS}}", &permissions)
            .replace("{{RING}}", &ring)
            .replace("{{HOURS}}", &hours)
            .replace("{{LISTENER}}", &escape(&listener))
            .replace("{{WEBHOOK}}", if webhook { "on" } else { "off" })
            .replace("{{CALENDAR}}", &calendar::render(&cal, "Snapshot"));
        pages.push((r, body));
    }
    let notes = notes()?;
    if !notes.is_empty() {
        header = header.replace(
            "<a href=\"/about/\">",
            "<a href=\"/notes/\">notes</a><a href=\"/about/\">",
        );
        let items = notes
            .iter()
            .map(|(r, _)| {
                format!(
                    "<li><a href=\"{}\">{}</a><p>{}</p></li>",
                    r.route,
                    escape(&r.title),
                    escape(&r.description)
                )
            })
            .collect::<String>();
        pages.push((
            Route {
                route: "/notes/".into(),
                slug: "notes".into(),
                title: "Notes — dakshck".into(),
                description: "Notes from my engineering journal.".into(),
            },
            format!("<section class=\"page-intro\"><h1>Notes</h1><ul>{items}</ul></section>"),
        ));
        pages.extend(notes);
    }
    let mut urls = String::new();
    for (r, body) in pages {
        let title = escape(&r.title);
        let desc = escape(&r.description);
        let image = escape(&format!("{base}/og.png"));
        let mut seo = String::from(
            r#"<meta name="author" content="Daksh Chordiya"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Daksh Chordiya — personal engineering journal"><meta name="twitter:creator" content="@dakshck_">"#,
        );
        if r.route == "/404.html" || preview {
            seo.push_str(r#"<meta name="robots" content="noindex">"#);
        }
        if r.route != "/404.html" {
            let url = escape(&format!("{base}{}", r.route));
            seo.push_str(&format!(
                "<link rel=\"canonical\" href=\"{url}\"><meta property=\"og:url\" content=\"{url}\">"
            ));
            seo.push_str(&structured_data(base, &r));
            urls.push_str(&format!("<url><loc>{url}</loc></url>"));
        }
        let boot = include_str!("../content/boot.html");
        let doc = format!(
            r##"<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="google-site-verification" content="LohhIEjWXoEt7nNOQsuGL_YeGWqrR8lu5AYvR7jGack" /><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><meta name="description" content="{desc}"><meta property="og:type" content="website"><meta property="og:site_name" content="dakshck"><meta property="og:title" content="{title}"><meta property="og:description" content="{desc}"><meta property="og:image" content="{image}"><meta name="twitter:card" content="summary_large_image">{seo}<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png?v=portrait-2"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/site.css"><script src="/preferences.js"></script><script type="module" src="/shell.js"></script>{bootstrap}</head><body>{boot}<a class="skip-link" href="#main">Skip to content</a>{header}<div class="site-shell"><main id="main" tabindex="-1">{body}</main>{footer}</div>{music}<div id="announcement" aria-live="polite" class="sr-only"></div></body></html>"##
        );
        let target = if r.route == "/404.html" {
            PathBuf::from("dist/404.html")
        } else {
            Path::new("dist")
                .join(r.route.trim_matches('/'))
                .join("index.html")
        };
        put(target, &doc)?;
    }
    put(
        "dist/sitemap.xml",
        &format!(
            r#"<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>"#
        ),
    )?;
    let robots = format!(
        "User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: {base}/sitemap.xml\nSitemap: {base}/entries.xml\n"
    );
    put("dist/robots.txt", &robots)?;
    Ok(())
}

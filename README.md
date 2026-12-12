# dakshck

A personal engineering journal. Rust generates complete HTML for every page. Small Leptos components run in WebAssembly for the byte simulator, project filters and listening card. The calendar uses the same Rust renderer on the server and in the browser.

## Run locally

Install Node 24, Rustup and Trunk 0.22.2. Run these commands from the project directory.

```sh
npm ci
cargo install --locked trunk --version 0.22.2
cargo build --locked --bin spotify --bin contributions
npm run build
npm run preview
```

Open http://127.0.0.1:4174. Set `PORT` to use another port. The build creates `dist/`. The preview runs the same Rust integration handlers locally when native binaries are available. It falls back to the dated contribution snapshot and an unavailable listening state otherwise.

## Configure Vercel

Import the GitHub repository. Choose the directory containing `Cargo.toml` and `vercel.json` as the Root Directory, Other as the framework, and Node.js 24.x. The checked-in configuration installs dependencies, runs `bash scripts/vercel-build.sh`, publishes `dist/`, and serves the Rust functions.

Open your project’s Environment Variables and add these values for Production. Save and redeploy for changes to take effect. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)

| Variable | Value | Purpose |
| --- | --- | --- |
| `LISTENBRAINZ_USERNAME` | `dakshck` | Public listening account. Also the default when unset. |
| `GITHUB_TOKEN` | Optional fine-grained GitHub token | Live contribution calendar. Store as a secret. |
| `SITE_URL` | `https://dakshck.vercel.app` | Stable production origin for canonical URLs and the sitemap. |

### Connect ListenBrainz and Web Scrobbler

1. Sign in to [ListenBrainz](https://listenbrainz.org/) and confirm your [public profile](https://listenbrainz.org/user/dakshck/).
2. In Helium, open Web Scrobbler’s options, open Accounts, and connect ListenBrainz. If it asks for a user token, copy it from [ListenBrainz settings](https://listenbrainz.org/settings/) directly into the extension. The portfolio reads public activity without credentials.
3. Play a track on a supported website in that browser. Check the extension recognizes its title and artist and scrobbling is enabled. ListenBrainz recommends submitting a completed listen after half the track or four minutes, whichever comes first. [ListenBrainz API guide](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html)
4. Set `LISTENBRAINZ_USERNAME=dakshck` in Vercel and deploy.
5. Check `/api/spotify` on your deployed domain. This existing address now serves ListenBrainz data and is retained for compatibility.

The card refreshes automatically every 10 seconds while visible, checks immediately when you return to the tab, and pauses polling while hidden. Successful responses have a five-second Vercel CDN cache. It shows Now playing and a visualizer while ListenBrainz reports a current track. Once that clears, it shows Last listened from the account’s saved history. Pausing can take time to appear because Web Scrobbler and ListenBrainz control the presence updates.

Tracks display even without a Spotify link. The card uses MusicBrainz links and cover artwork when ListenBrainz provides matching metadata. Reduced-motion preferences stop the visualizer animation.

| API state | Meaning |
| --- | --- |
| `playing` | Current track from ListenBrainz |
| `recent` | Latest saved listen while idle |
| `empty` | No saved listening history |
| `unavailable` | Account or service could not be reached |
| `rate-limited` | ListenBrainz requested a delay |

If the card is empty, check your public profile and the Web Scrobbler connection. If unavailable, confirm the username and service availability. Browser scrobbling follows music played in the browser where the extension runs.

### Connect the GitHub calendar

In GitHub, open Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Select your account, Public repositories, and an expiration date. Leave additional permissions at their defaults and save the generated token as `GITHUB_TOKEN` in Vercel. The function reads contribution counts for `dakshck`. Without a usable token, the site displays the dated snapshot in `content/calendar.json`. Run `npm run refresh:github` and rebuild to refresh that snapshot. [GitHub token guide](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

After deployment, `/api/contributions` returns `source: GitHub` for live data or `source: Snapshot` for the saved calendar. Responses are cached for 30 minutes.

## Search engine setup

1. Set `SITE_URL=https://dakshck.vercel.app` in Vercel Production and deploy.
2. In Google Search Console, sign in with `dakshck12@gmail.com`. Add a URL-prefix property for `https://dakshck.vercel.app/`.
3. Choose HTML tag verification. Copy Google’s complete `<meta name="google-site-verification" ...>` tag. In `rust/prerender.rs`, find the HTML template beginning `<!doctype html>`. Insert the tag inside its `<head>`, after `<meta charset="utf-8">`.
4. Commit and push the change. Wait for Vercel’s production deployment to be Ready. View the live homepage’s source and confirm the verification tag is present. Return to Search Console and click Verify. Keep the tag in the source for future verification. [Google verification guide](https://support.google.com/webmasters/answer/9008080)
5. Open Sitemaps and submit `sitemap.xml`. Confirm it resolves to `https://dakshck.vercel.app/sitemap.xml` and the submission reaches Success.
6. Inspect `https://dakshck.vercel.app/` using URL Inspection. Run Test Live URL and confirm it can be indexed, then Request Indexing. Repeat for `/about/` and `/projects/`. [Google indexing guide](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)
7. In Bing Webmaster Tools, import the verified property from Google Search Console. Confirm the sitemap was imported and use URL Inspection on the homepage. [Bing import guide](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b)

For name searches, edit the home title in `content/routes.json` to `Daksh Chordiya (dakshck) — C, Linux & Projects`. The visible homepage already includes the full name. Use accurate descriptions and keep your name and portfolio URL consistent on your public profiles. Search Console’s Performance report shows impressions, clicks and average position for the query `daksh chordiya` once enough data is available. Search engines determine indexing and rankings.

## Content and checks

- Edit page content in `content/pages/`, metadata in `content/routes.json`, and shared navigation and footer in `content/`. The Markdown frontmatter format is in `content/notes/README.md`.
- Theme, reduced-motion preferences and original ambient audio use browser APIs. Audio starts on request and continues across internal route changes. Listening activity updates independently.
- Run `cargo fmt --check`, `cargo check --all-targets`, `cargo clippy --all-targets -- -D warnings`, `cargo clippy --target wasm32-unknown-unknown --bin journal -- -D warnings`, `cargo test --all-targets` and `npm run build`.
- Static checks verify internal links and assets, prerendered content, the simulator default, contribution placement and public bundles.

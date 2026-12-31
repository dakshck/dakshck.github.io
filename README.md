# dakshck

A personal engineering journal. Rust generates the page templates and static pages. A small server function renders the current homepage, article and project indexes, and published entries on request. Project and article links are present in the initial HTML; JavaScript adds filtering without being required to read the listings. Small Leptos components run in WebAssembly for the byte simulator, project filters and listening card. The calendar uses the same Rust renderer on the server and in the browser.

## Run locally

Install Node 24, Rustup and Trunk 0.22.2. Run these commands from the project directory.

```sh
npm ci
cargo install --locked trunk --version 0.22.2
cargo build --locked --bin spotify --bin contributions --bin repositories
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
| `SCROBBLER_WEBHOOK_SECRET` | Optional 64-character random hex string | Enables direct playback events for faster pauses and resumes. |
| `GITHUB_TOKEN` | Optional fine-grained GitHub token | Live contribution calendar. Store as a secret. |
| `SITE_URL` | `https://dakshck.vercel.app` | Stable production origin for canonical URLs and the sitemap. |

### Publishing with Turso

1. In the [Vercel project](https://vercel.com/daksh9/dakshck), open **Storage** and choose [Turso Cloud](https://vercel.com/marketplace/tursocloud). Create or connect a database on the free plan. Choose the **dakshck** project and Production. Leave the variable prefix blank.
2. In **Settings → Environment Variables**, check that the integration supplied `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. For an existing database outside Marketplace, use its libsql URL and a database-scoped read/write token. The first request creates the tables.
3. Add **ADMIN_USERNAME** (for example, `dakshck`) and **ADMIN_PASSWORD** (a long, unique password from a password manager) to Production only. Keep the password and token in Vercel. No values go in the repository or browser bundle.
4. Deploy once after connecting the database and setting these values. Go to [Write](https://dakshck.vercel.app/write/), sign in, choose **Article** or **Project**, enter a title and text, and publish. The session lasts eight hours. Signing out invalidates it.
5. Choose an entry under **Your writing** to update, unpublish or delete it. Unpublished entries stay in the private library. Publishing leaves the Rust build untouched. New entries appear on the next page load, with their own URLs and a second sitemap at [entries.xml](https://dakshck.vercel.app/entries.xml).
6. Open **Software & gear** below the composer to change the lists in **Off the clock**. Use one item per line. Save changes to publish both lists immediately. Leave a list blank to hide it.

The form accepts Markdown. For a new website, choose **Project**, select **Web**, enter its title, and describe it in the body. Add a link with `[Visit the website](https://example.com)`. The first paragraph supplies the archive summary. Taskman, Filepeek, the portfolio and Glint Studio start as documents in `content/projects/`. The database imports them once, so editing or deleting one works just like any other entry. The homepage shows the two latest published projects.

[Reads](https://dakshck.vercel.app/reads/) lists published Markdown articles newest first. The homepage shows the four latest entries with dates, and each article suggests up to three other reads. Add, edit, unpublish or delete articles from Write. The archive checks for changes every 30 seconds while visible. Reading time is estimated at 220 words per minute, rounded up. Medium remains a social profile link. Former imported article URLs redirect to their original Medium posts without fetching the feed.

For a local writing desk, set `LOCAL_WRITING=persist`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` before starting `npm run preview`. Your entries stay in the ignored `.local-writing.db` across restarts. Use `LOCAL_WRITING=1` for a disposable in-memory preview. Run `npm run test:publishing` for isolated publishing tests. The preview never writes to Turso.

Code changes still require a deployment. The Vercel build checks a pinned Trunk release against its SHA-256 checksum and uses that binary to skip compiling Trunk from source.

### Connect ListenBrainz and Web Scrobbler

1. Sign in to [ListenBrainz](https://listenbrainz.org/) and confirm your [public profile](https://listenbrainz.org/user/dakshck/).
2. In Helium, open Web Scrobbler’s options, open Accounts, and connect ListenBrainz. If it asks for a user token, copy it from [ListenBrainz settings](https://listenbrainz.org/settings/) directly into the extension. The portfolio reads public activity without credentials.
3. Play a track on a supported website in that browser. Check the extension recognizes its title and artist and scrobbling is enabled. ListenBrainz recommends submitting a completed listen after half the track or four minutes, whichever comes first. [ListenBrainz API guide](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html)
4. Set `LISTENBRAINZ_USERNAME=dakshck` in Vercel and deploy.
5. Check `/api/spotify` on your deployed domain. This existing address now serves ListenBrainz data and is retained for compatibility.

While the card is visible it subscribes to ListenBrainz events, rechecks playback every two seconds, and checks again when you return. The normal API has a one-second CDN cache. A new event triggers a fresh check. Refreshes leave the existing card in place. While the API is unreachable the browser can restore the last successful track for up to seven days and labels it as history. A successful empty response clears the saved track. When the playing record clears, the latest saved song appears as **Last played**. [ListenBrainz expires presence based on track duration](https://listenbrainz.readthedocs.io/en/latest/developers/architecture.html), so a pause can otherwise take until the end of the track to appear.

The card prefers supplied cover art and uses Apple’s public catalog to match missing artwork by artist and release or song title. If no match is available it displays a vinyl record. A missing Spotify track URL opens a song search. Reduced motion stops the visualizer and record animation.

### Optional direct pause and resume events

1. Generate a dedicated random value locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep it private. Never reuse an account token.
2. Add it as `SCROBBLER_WEBHOOK_SECRET` in the Vercel project’s **Production** environment, mark it sensitive and redeploy. Only an enabled flag reaches the browser.
3. Open Web Scrobbler’s options in Helium. Under **Accounts → Webhook**, add an application named `dakshck` with the URL `https://dakshck.vercel.app/api/playback/?key=YOUR_RANDOM_VALUE`. Replace the placeholder locally. Keep the trailing slash before the question mark. Treat the full URL as a password. Keep ListenBrainz connected for history.
4. Play, pause and resume a track. With the card visible, the page checks the latest event about every 1.2 seconds. The public `/api/playback/` returns the latest song while cached, 204 while idle, or 404 if the integration is disabled. Never include the key in a browser test URL.

The [Web Scrobbler webhook](https://github.com/web-scrobbler/web-scrobbler/wiki/Webhook-API) sends song data to your project, including tracks paused before they enter history. Only the current song’s display fields and timing are cached in [Vercel Runtime Cache](https://vercel.com/docs/runtime-cache). Closing a tab without a pause event can still leave the presence active until expiry. To disconnect, remove the webhook in the extension and the variable in Vercel, then redeploy.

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

### Public repositories

The homepage shows the first three entries from [the repository archive](https://dakshck.vercel.app/projects/repos/). The Rust function at `/api/repositories/` orders public repositories by the last commit on each default branch. The list refreshes every five minutes while visible. On failure, the page keeps its last working list or the dated snapshot in `content/repositories.json`. The same optional GitHub token increases the available API quota.

## Search engine setup

1. Set `SITE_URL=https://dakshck.vercel.app` in Vercel Production and deploy.
2. In Google Search Console, sign in with `dakshck12@gmail.com`. Add a URL-prefix property for `https://dakshck.vercel.app/`.
3. The Google verification tag is already in the HTML generated by `rust/prerender.rs`. Keep it there. If verification is pending, select HTML tag and click Verify. [Google verification guide](https://support.google.com/webmasters/answer/9008080)
4. Open Sitemaps and submit both `sitemap.xml` and `entries.xml`. The first contains the main pages; the second updates when articles and projects are published, edited or removed. Confirm both submissions reach Success. Both are also declared in `robots.txt`.
5. Inspect `https://dakshck.vercel.app/` using URL Inspection. Run Test Live URL and confirm it can be indexed, then Request Indexing. Repeat for `/about/` and `/projects/`. [Google indexing guide](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)
6. In Bing Webmaster Tools, import the verified property from Google Search Console. Confirm the sitemap was imported and use URL Inspection on the homepage. [Bing import guide](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b)

The generated pages include full-name titles, canonical links, profile and website structured data. Articles and project notes include author identity, publication and modification dates, breadcrumbs and social previews. Preview deployments, missing entries, the writing desk and JSON responses are marked `noindex`. The public crawl rules permit Google, Bing and Brave. [Brave crawler documentation](https://search.brave.com/help/brave-search-crawler).

Search-console submission requires the owner's account; deploying the code does not submit or verify a property. Use accurate descriptions and keep your name and portfolio URL consistent on your public profiles. Search Console’s Performance report shows impressions, clicks and average position for `daksh chordiya` and `dakshck` once enough data is available. Search engines determine indexing and rankings; no code change guarantees first place.

## Content and checks

- Edit page content in `content/pages/`, metadata in `content/routes.json`, and shared navigation and footer in `content/`. The Markdown frontmatter format is in `content/notes/README.md`.
- Theme, reduced-motion preferences and the original fingerpicked guitar loop **After Rain** use browser APIs. Music is on by default. Playback starts when the browser allows it, sometimes on the first interaction. The waveform toggle remembers a visitor’s choice across visits. Playback continues across internal route changes. Listening activity updates independently.
- Run `cargo fmt --check`, `cargo check --all-targets`, `cargo clippy --all-targets -- -D warnings`, `cargo clippy --target wasm32-unknown-unknown --bin journal -- -D warnings`, `cargo test --all-targets`, `node scripts/check-playback.mjs` and `npm run build`.
- Static checks verify internal links and assets, prerendered content, the simulator default, contribution placement and public bundles.

The original guitar arrangement uses fingerstyle notes from [Meta Nylon Guitar](https://github.com/facebookincubator/Meta-open-sound/tree/514c926efecdb3c7812bf00eedf8e5c8d61dd681/systems/instruments/meta-nylon-guitar) (CC0). It loads only when a visitor turns sound on.

# dakshck

A personal engineering journal. Rust generates the complete HTML for every page. Small Leptos components run in WebAssembly for the byte simulator, project filters and Spotify. The calendar renders from the same Rust code on the server and in the browser. Native links and project write-ups work on the first response.

## Run locally

Install Node 24, Rustup and Trunk 0.22.2. From this directory run:

```sh
npm ci
cargo install --locked trunk --version 0.22.2
npm run build
npm run preview
```

Open http://127.0.0.1:4174. Set PORT for another port. The production build creates dist/. The preview runs the same Rust integration handlers locally when the native binaries are available, and serves the dated snapshot and unavailable listening state otherwise. The production functions use Vercel's Rust runtime and CDN cache.

## Set up Vercel

1. Import the GitHub repository as a Vercel project. Choose the directory containing `Cargo.toml` and `vercel.json` as the **Root Directory**, **Other** as the framework, and **24.x** as the Node.js version.
2. Use the checked-in settings. Vercel runs `npm ci`, builds with `bash scripts/vercel-build.sh`, publishes `dist/`, and serves the two Rust functions under `/api/`.
3. In the Vercel dashboard, select **your project → Environment Variables**. Add each key below to **Production**. Choose **Preview** as well only for preview deployments that need access. Store credentials as **Secret** values. The empty [.env.example](.env.example) lists the names for reference. [Vercel environment variable guide](https://vercel.com/docs/environment-variables/managing-environment-variables)

| Key | Where to get the value | When to set it |
| --- | --- | --- |
| `SPOTIFY_CLIENT_ID` | Spotify developer app settings → Client ID | Spotify card |
| `SPOTIFY_CLIENT_SECRET` | The same app → View client secret | Spotify card |
| `SPOTIFY_REFRESH_TOKEN` | The one-time authorization below | Spotify card |
| `GITHUB_TOKEN` | A fine-grained GitHub personal access token as described below | Optional, for the live calendar |
| `SITE_URL` | Your HTTPS production origin, such as `https://your-domain.example` | Optional Config value for a custom domain. Vercel supplies a production hostname by default. |

### Connect your Spotify account

1. Sign in to the Spotify developer dashboard with the account whose listening activity you want to share. Create a **Web API** app. Personal-tier apps require Premium for the app owner. [Developer dashboard](https://developer.spotify.com/dashboard) · [Spotify access tiers](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers)
2. In the app settings, add and save this exact redirect URI, including the port and path. The authorization helper runs on your own computer. [Spotify redirect URI rules](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri)

   ```text
   http://127.0.0.1:8888/callback
   ```

3. Add the app's client ID and secret to the matching Vercel variables. Then open **PowerShell** in the project directory and run the block below. In the credential prompt, enter the **client ID** as the user name and the **client secret** as the password. This keeps the secret out of your shell history and clears the temporary environment variables afterward.

   ```powershell
   $spotifyApp = Get-Credential -Message 'Spotify client ID and client secret'
   try {
       $env:SPOTIFY_CLIENT_ID = $spotifyApp.UserName
       $env:SPOTIFY_CLIENT_SECRET = $spotifyApp.GetNetworkCredential().Password
       npm run spotify:authorize
   } finally {
       Remove-Item Env:SPOTIFY_CLIENT_ID, Env:SPOTIFY_CLIENT_SECRET -ErrorAction SilentlyContinue
       Remove-Variable spotifyApp
   }
   ```

4. Open the authorization URL printed in the terminal. Confirm the listening account and approve `user-read-currently-playing` and `user-read-recently-played`. The local callback displays the refresh token. Copy it directly into `SPOTIFY_REFRESH_TOKEN` in Vercel, save it, and close the callback tab. The helper writes no token to disk or console.

### Connect the GitHub calendar

In GitHub, open **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Choose your account as the resource owner, select **Public repositories**, give the token an expiration date and leave additional permissions at their defaults. Copy the generated value into `GITHUB_TOKEN` in Vercel. The function reads contribution counts for `dakshck`. Without this key, the site displays the dated public snapshot in `content/calendar.json`. Run `npm run refresh:github` and rebuild to refresh that snapshot manually. [GitHub token guide](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

### Redeploy and verify

Deploy the project after saving the variables. For an existing deployment, open **Deployments**, select the intended environment's latest deployment, and choose **Redeploy**. Repeat after rotating a key or token. [Vercel environment variable guide](https://vercel.com/docs/environment-variables/managing-environment-variables)

| Open on the deployed domain | Expected result |
| --- | --- |
| `/api/spotify` while a track plays | JSON with `"status":"playing"` and the track title. The Spotify card shows its equalizer. |
| `/api/spotify` after pausing | `recent` for the latest history entry, `paused` if only the paused track is available, or `empty` when neither is available. Allow for the 40-second cache and the visible card's 45-second refresh. |
| `/api/contributions` | `"source":"GitHub"` for a live response, or `"source":"Snapshot"` for the saved calendar. Responses are cached for 30 minutes. |

If Spotify returns `unavailable`, check that all three values belong to the same Spotify app and are set in the environment you deployed. Repeat authorization for an expired or revoked refresh token, then redeploy. A `rate-limited` response means Spotify has requested a delay. If GitHub continues to return the snapshot, check the token expiration and deployment environment.

## Content and verification

- Edit page content in content/pages/, metadata in content/routes.json, shared navigation and footer in content/. The Markdown frontmatter format is in content/notes/README.md.
- The theme, reduced-motion preference and original ambient audio are handled by browser APIs. Audio starts on request and continues across internal route changes. The album card reports Spotify activity independently.
- Run `cargo fmt --check`, `cargo check --all-targets`, `cargo clippy --all-targets -- -D warnings`, `cargo clippy --target wasm32-unknown-unknown --bin journal -- -D warnings`, `cargo test --all-targets` and `npm run build`.
- The static check verifies all internal links and assets, prerendered content, the simulator default, contribution placement and public bundles. Real Spotify account playback and live authenticated GitHub require the owner's authorization.

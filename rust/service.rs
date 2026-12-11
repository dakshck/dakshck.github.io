use serde_json::Value;
use std::time::Duration;
use vercel_runtime::{Error, Response, ResponseBody};
pub fn client() -> Result<reqwest::Client, reqwest::Error> {
    reqwest::Client::builder()
        .user_agent("dakshck-portfolio")
        .timeout(Duration::from_secs(6))
        .build()
}
pub fn response(status: u16, body: Value, cache: u32) -> Result<Response<ResponseBody>, Error> {
    Ok(Response::builder()
        .status(status)
        .header("Content-Type", "application/json; charset=utf-8")
        .header("Cache-Control", "public, max-age=0, must-revalidate")
        .header(
            "Vercel-CDN-Cache-Control",
            format!("public, s-maxage={cache}"),
        )
        .body(ResponseBody::from(body.to_string()))?)
}

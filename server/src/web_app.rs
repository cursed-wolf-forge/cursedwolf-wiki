use axum::{
    body::Body,
    extract::Request,
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use rust_embed::{EmbeddedFile, RustEmbed};

const POLICY: &str = "default-src 'self'; img-src 'self' https: data: blob:; \
    media-src 'self' https: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; \
    frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; \
    frame-ancestors 'none'";

#[derive(RustEmbed)]
#[folder = "../web/dist"]
#[allow_missing = true]
struct WebApp;

/// Serves the built web app. Any path that is not one of its files is a page
/// address, which the app itself routes.
pub async fn serve_web_app(request: Request) -> Response {
    let path = request.uri().path().trim_start_matches('/');
    if let Some(file) = WebApp::get(path) {
        return to_response(path, file, request.headers());
    }
    if path.starts_with("assets/") {
        return StatusCode::NOT_FOUND.into_response();
    }
    match WebApp::get("index.html") {
        Some(file) => to_response("index.html", file, request.headers()),
        None => (
            StatusCode::NOT_FOUND,
            "The web app is not built. Run: npm --prefix web run build",
        )
            .into_response(),
    }
}

fn to_response(path: &str, file: EmbeddedFile, request: &HeaderMap) -> Response {
    let hash = file.metadata.sha256_hash();
    let hash: String = hash[..16]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    // Weak, because the reply may be compressed.
    let etag = format!("W/\"{hash}\"");
    let caching = match path.starts_with("assets/") {
        true => "public, max-age=31536000, immutable",
        false => "no-cache",
    };
    let known = request
        .get(header::IF_NONE_MATCH)
        .is_some_and(|value| value.as_bytes() == etag.as_bytes());
    let headers = [
        (header::CONTENT_TYPE, file.metadata.mimetype()),
        (header::CACHE_CONTROL, caching),
        (header::ETAG, etag.as_str()),
        (header::CONTENT_SECURITY_POLICY, POLICY),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::REFERRER_POLICY, "same-origin"),
    ]
    .map(|(name, value)| (name, HeaderValue::from_str(value).expect("ASCII header")));
    match known {
        true => (StatusCode::NOT_MODIFIED, headers).into_response(),
        false => (headers, Body::from(file.data)).into_response(),
    }
}

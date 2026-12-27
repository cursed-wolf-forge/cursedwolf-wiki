use axum::{
    extract::Request,
    http::{HeaderMap, Method, header},
    middleware::Next,
    response::{IntoResponse, Response},
};

use crate::{api_types::ErrorCode, error::ApiError};

/// Refuses requests another website could have caused: a foreign `Host` means
/// DNS rebinding, a missing `X-Wiki` or foreign `Origin` a cross-site write.
pub async fn guard(request: Request, next: Next) -> Response {
    match find_refusal(request.method(), request.headers()) {
        Some(message) => ApiError::new(ErrorCode::Forbidden, message).into_response(),
        None => next.run(request).await,
    }
}

fn find_refusal(method: &Method, headers: &HeaderMap) -> Option<&'static str> {
    let text = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
    let Some(host) = text(header::HOST.as_str()).filter(|host| is_own_host(host)) else {
        return Some("The wiki does not answer to this host name.");
    };
    if matches!(*method, Method::GET | Method::HEAD) {
        return None;
    }
    if text("x-wiki") != Some("1") {
        return Some("Writes need the X-Wiki header.");
    }
    if headers.contains_key(header::ORIGIN) {
        let origin = text(header::ORIGIN.as_str()).and_then(|origin| {
            origin
                .strip_prefix("https://")
                .or_else(|| origin.strip_prefix("http://"))
        });
        if !origin.is_some_and(|authority| authority.eq_ignore_ascii_case(host)) {
            return Some("Writes must come from the wiki's own pages.");
        }
    }
    None
}

fn is_own_host(host: &str) -> bool {
    let name = match host.strip_prefix('[') {
        Some(rest) => rest.split_once(']').map_or("", |(name, _)| name),
        None => host.split_once(':').map_or(host, |(name, _)| name),
    };
    let name = name.to_ascii_lowercase();
    matches!(name.as_str(), "localhost" | "127.0.0.1" | "::1")
        || name
            .strip_suffix(".ts.net")
            .is_some_and(|rest| !rest.is_empty())
}

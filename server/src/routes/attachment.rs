use axum::{
    extract::{Path, Request, State},
    http::{HeaderValue, header},
    response::{IntoResponse, Response},
};
use tower::ServiceExt;
use tower_http::services::ServeFile;

use crate::{
    error::ApiResult,
    identity::Person,
    wiki::{AttachmentType, Wiki},
};

/// An SVG opened on its own would otherwise run scripts as the wiki.
const SANDBOX: &str = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
/// Browsers do not open a PDF in a sandbox, and a PDF cannot act as the wiki.
const PDF_POLICY: &str = "default-src 'none'; style-src 'unsafe-inline'; object-src 'self'";

pub async fn get_attachment(
    State(wiki): State<Wiki>,
    person: Person,
    Path(path): Path<String>,
    request: Request,
) -> ApiResult<Response> {
    let attachment = wiki.find_attachment(&person, &path).await?;
    let (mime, policy, disposition) = match attachment.kind {
        AttachmentType::Image { mime, .. } => (mime, SANDBOX, "inline"),
        AttachmentType::Pdf => ("application/pdf", PDF_POLICY, "inline"),
        AttachmentType::Other => ("application/octet-stream", SANDBOX, "attachment"),
    };
    let Ok(response) = ServeFile::new(&attachment.file).oneshot(request).await;
    let headers = [
        (header::CONTENT_TYPE, mime),
        (header::CONTENT_SECURITY_POLICY, policy),
        (header::CONTENT_DISPOSITION, disposition),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::CACHE_CONTROL, "private, no-cache"),
    ];
    let mut response = response.into_response();
    for (name, value) in headers {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    Ok(response)
}

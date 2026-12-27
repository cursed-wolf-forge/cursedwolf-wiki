mod attachment;
mod draft;
mod file;
mod health;
mod history;
mod me;
mod page;
mod search_index;
mod tree;

use std::future::Future;

use axum::{
    Router,
    extract::DefaultBodyLimit,
    middleware::from_fn,
    routing::{get, post},
};
use tower_http::{
    compression::CompressionLayer,
    trace::{DefaultMakeSpan, DefaultOnResponse, TraceLayer},
};
use tracing::Level;

use crate::{
    api_types::ErrorCode,
    error::{ApiError, ApiResult},
    guard::guard,
    web_app::serve_web_app,
    wiki::Wiki,
};

const MAX_JSON: usize = 5 * 1024 * 1024;

pub fn build_app(wiki: Wiki) -> Router {
    let api = Router::new()
        .route("/me", get(me::get_me))
        .route("/tree", get(tree::get_tree))
        .route(
            "/page",
            get(page::get_page)
                .put(page::put_page)
                .post(page::post_page)
                .delete(page::delete_page),
        )
        .route("/page/move", post(page::post_page_move))
        .route("/drafts", get(draft::get_drafts))
        .route(
            "/draft",
            get(draft::get_draft)
                .put(draft::put_draft)
                .delete(draft::delete_draft),
        )
        .route("/file", post(file::post_file))
        .route("/history", get(history::get_history))
        .route("/version", get(history::get_version))
        .route("/search-index", get(search_index::get_search_index))
        .route("/health", get(health::get_health))
        .fallback(async || ApiError::not_found("There is no such API route."))
        .method_not_allowed_fallback(async || {
            ApiError::new(
                ErrorCode::MethodNotSupported,
                "This route has no such method.",
            )
        })
        .layer(DefaultBodyLimit::max(MAX_JSON));
    // Attachments are compressed formats already, and may be served in ranges.
    let attachments = Router::new().route("/files/{*path}", get(attachment::get_attachment));
    Router::new()
        .nest("/api", api)
        .fallback(get(serve_web_app))
        .layer(CompressionLayer::new())
        .merge(attachments)
        .layer(from_fn(guard))
        .layer(
            TraceLayer::new_for_http()
                .make_span_with(DefaultMakeSpan::new().level(Level::INFO))
                .on_response(DefaultOnResponse::new().level(Level::INFO)),
        )
        .with_state(wiki)
}

/// Runs a write to its end even when the browser hangs up half-way.
async fn finish<T: Send + 'static>(
    write: impl Future<Output = ApiResult<T>> + Send + 'static,
) -> ApiResult<T> {
    match tokio::spawn(write).await {
        Ok(result) => result,
        Err(error) => Err(anyhow::Error::from(error).into()),
    }
}

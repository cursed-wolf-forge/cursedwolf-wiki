use axum::{
    Json,
    body::Body,
    extract::State,
    http::{HeaderMap, header::CONTENT_LENGTH},
};
use serde::Deserialize;

use crate::{
    api_types::UploadReply,
    error::{ApiError, ApiResult, QueryOf},
    identity::Person,
    pages::{DraftId, PagePath},
    wiki::{DraftKey, DraftTarget, MAX_UPLOAD, Wiki},
};

/// Exactly one of `path` and `draftId` is given.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadQuery {
    path: Option<PagePath>,
    draft_id: Option<DraftId>,
    name: String,
}

pub async fn post_file(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<UploadQuery>,
    headers: HeaderMap,
    body: Body,
) -> ApiResult<Json<UploadReply>> {
    let key = DraftKey {
        person: person.slug,
        target: DraftTarget::from_query(query.path, query.draft_id)?,
    };
    let declared = headers
        .get(CONTENT_LENGTH)
        .and_then(|length| length.to_str().ok()?.parse::<usize>().ok());
    if declared.is_some_and(|length| length > MAX_UPLOAD) {
        return Err(ApiError::too_large("Files can be at most 20 MB."));
    }
    Ok(Json(wiki.store_upload(&key, &query.name, body).await?))
}

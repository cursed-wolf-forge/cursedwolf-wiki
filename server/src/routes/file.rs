use axum::{Json, body::Body, extract::State};
use serde::Deserialize;

use crate::{
    api_types::UploadReply,
    error::{ApiResult, QueryOf},
    identity::Person,
    pages::{DraftId, PagePath},
    wiki::{DraftKey, DraftTarget, Wiki},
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
    body: Body,
) -> ApiResult<Json<UploadReply>> {
    let key = DraftKey {
        person: person.slug,
        target: DraftTarget::from_query(query.path, query.draft_id)?,
    };
    Ok(Json(wiki.store_upload(&key, &query.name, body).await?))
}

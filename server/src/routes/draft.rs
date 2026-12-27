use axum::{Json, extract::State, http::StatusCode};
use serde::Deserialize;

use super::finish;
use crate::{
    api_types::{Draft, DraftList, SaveDraftReply, SaveDraftRequest},
    error::{ApiError, ApiResult, JsonBody, QueryOf},
    identity::Person,
    pages::{DraftId, PagePath},
    wiki::{DraftKey, DraftTarget, Wiki},
};

/// Exactly one of the two is given.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftQuery {
    path: Option<PagePath>,
    draft_id: Option<DraftId>,
}

impl DraftQuery {
    fn into_key(self, person: &Person) -> ApiResult<DraftKey> {
        Ok(DraftKey {
            person: person.slug.clone(),
            target: DraftTarget::from_query(self.path, self.draft_id)?,
        })
    }
}

pub async fn get_drafts(State(wiki): State<Wiki>, person: Person) -> ApiResult<Json<DraftList>> {
    Ok(Json(wiki.load_draft_list(&person).await?))
}

pub async fn get_draft(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<DraftQuery>,
) -> ApiResult<Json<Draft>> {
    let draft = wiki.load_draft(&query.into_key(&person)?).await?;
    draft
        .map(Json)
        .ok_or_else(|| ApiError::not_found("There is no such draft."))
}

pub async fn put_draft(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<DraftQuery>,
    JsonBody(request): JsonBody<SaveDraftRequest>,
) -> ApiResult<Json<SaveDraftReply>> {
    let key = query.into_key(&person)?;
    let saved_at = finish(async move { wiki.save_draft(&person, &key, request).await }).await?;
    Ok(Json(SaveDraftReply { saved_at }))
}

pub async fn delete_draft(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<DraftQuery>,
) -> ApiResult<StatusCode> {
    let key = query.into_key(&person)?;
    finish(async move { wiki.discard_draft(&key).await }).await?;
    Ok(StatusCode::NO_CONTENT)
}

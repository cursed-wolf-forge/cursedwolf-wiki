use axum::{Json, extract::State};
use serde::Deserialize;

use super::finish;
use crate::{
    api_types::{
        CreatePageRequest, DeletePageReply, MovePageReply, MovePageRequest, Page, SavePageReply,
        SavePageRequest,
    },
    error::{ApiResult, JsonBody, QueryOf},
    identity::Person,
    pages::PagePath,
    wiki::Wiki,
};

#[derive(Deserialize)]
pub struct PageQuery {
    pub path: PagePath,
}

pub async fn get_page(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<PageQuery>,
) -> ApiResult<Json<Page>> {
    Ok(Json(wiki.load_page(&person, &query.path).await?))
}

pub async fn put_page(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<PageQuery>,
    JsonBody(request): JsonBody<SavePageRequest>,
) -> ApiResult<Json<SavePageReply>> {
    finish(async move { wiki.save_page(&person, &query.path, request).await })
        .await
        .map(Json)
}

pub async fn post_page(
    State(wiki): State<Wiki>,
    person: Person,
    JsonBody(request): JsonBody<CreatePageRequest>,
) -> ApiResult<Json<Page>> {
    finish(async move { wiki.create_page(&person, request).await })
        .await
        .map(Json)
}

pub async fn post_page_move(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<PageQuery>,
    JsonBody(request): JsonBody<MovePageRequest>,
) -> ApiResult<Json<MovePageReply>> {
    finish(async move { wiki.move_page(&person, &query.path, request).await })
        .await
        .map(Json)
}

pub async fn delete_page(
    State(wiki): State<Wiki>,
    person: Person,
    QueryOf(query): QueryOf<PageQuery>,
) -> ApiResult<Json<DeletePageReply>> {
    let deleted = finish(async move { wiki.delete_page(&person, &query.path).await }).await?;
    Ok(Json(DeletePageReply { deleted }))
}

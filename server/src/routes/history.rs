use axum::{Json, extract::State};
use serde::Deserialize;

use super::page::PageQuery;
use crate::{
    api_types::{History, PageVersion},
    error::{ApiResult, QueryOf},
    identity::Person,
    pages::PagePath,
    wiki::Wiki,
};

#[derive(Deserialize)]
pub struct VersionQuery {
    path: PagePath,
    sha: String,
}

pub async fn get_history(
    State(wiki): State<Wiki>,
    _: Person,
    QueryOf(query): QueryOf<PageQuery>,
) -> ApiResult<Json<History>> {
    Ok(Json(wiki.load_history(&query.path).await?))
}

pub async fn get_version(
    State(wiki): State<Wiki>,
    _: Person,
    QueryOf(query): QueryOf<VersionQuery>,
) -> ApiResult<Json<PageVersion>> {
    Ok(Json(wiki.load_version(&query.path, &query.sha).await?))
}

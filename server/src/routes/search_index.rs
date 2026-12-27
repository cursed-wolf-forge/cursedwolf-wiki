use axum::{Json, extract::State};

use crate::{api_types::SearchIndex, identity::Person, wiki::Wiki};

pub async fn get_search_index(State(wiki): State<Wiki>, _: Person) -> Json<SearchIndex> {
    Json(wiki.to_search_index())
}

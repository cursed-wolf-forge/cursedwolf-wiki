use axum::{Json, extract::State};

use crate::{api_types::Health, wiki::Wiki};

pub async fn get_health(State(wiki): State<Wiki>) -> Json<Health> {
    Json(wiki.to_health())
}

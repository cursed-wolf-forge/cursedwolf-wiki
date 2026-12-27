use axum::{Json, extract::State};

use crate::{api_types::Tree, identity::Person, wiki::Wiki};

pub async fn get_tree(State(wiki): State<Wiki>, _: Person) -> Json<Tree> {
    Json(wiki.to_tree())
}

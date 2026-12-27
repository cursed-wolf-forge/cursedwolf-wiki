use axum::{Json, extract::State};

use crate::{api_types::Me, identity::Person, wiki::Wiki};

pub async fn get_me(State(wiki): State<Wiki>, person: Person) -> Json<Me> {
    Json(Me {
        name: person.name,
        email: person.email,
        person: person.slug,
        repo_url: wiki.repo_url(),
    })
}

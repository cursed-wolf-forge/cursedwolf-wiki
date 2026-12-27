use anyhow::{Context, Result};
use axum::{
    extract::FromRequestParts,
    http::{HeaderMap, request::Parts},
};

use crate::{
    api_types::ErrorCode,
    config::IdentitySource,
    error::ApiError,
    git::{Git, load_config},
    pages::to_slug,
    wiki::Wiki,
};

/// The person making a request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Person {
    pub name: String,
    pub email: String,
    /// Names their draft branches.
    pub slug: String,
}

/// Where requests' people come from.
#[derive(Debug, Clone)]
pub enum Identity {
    Local(Person),
    Tailscale,
}

impl Identity {
    pub(crate) async fn load(source: IdentitySource, git: &Git) -> Result<Self> {
        if source == IdentitySource::Tailscale {
            return Ok(Self::Tailscale);
        }
        let name = load_config(git, "user.name").await?;
        let email = load_config(git, "user.email").await?;
        let person = name
            .zip(email)
            .and_then(|(name, email)| Person::new(&name, &email));
        Ok(Self::Local(person.context(
            "Git has no user.name and user.email, which name the person when WIKI_IDENTITY is local",
        )?))
    }

    fn person(&self, headers: &HeaderMap) -> Option<Person> {
        match self {
            Self::Local(person) => Some(person.clone()),
            Self::Tailscale => {
                let read = |name| Some(decode_words(headers.get(name)?.to_str().ok()?));
                Person::new(
                    &read("tailscale-user-name")?,
                    &read("tailscale-user-login")?,
                )
            }
        }
    }
}

impl Person {
    fn new(name: &str, email: &str) -> Option<Self> {
        // Git drops these characters from a signature and refuses an empty one.
        let clean = |text: &str| {
            let text: String = text
                .chars()
                .filter(|c| !c.is_control() && !"<>".contains(*c))
                .collect();
            Some(text.trim().to_owned()).filter(|text| text.contains(char::is_alphanumeric))
        };
        let email = clean(email)?;
        Some(Self {
            name: clean(name)?,
            slug: to_slug(&email, "person"),
            email,
        })
    }
}

impl FromRequestParts<Wiki> for Person {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, wiki: &Wiki) -> Result<Self, ApiError> {
        wiki.identity().person(&parts.headers).ok_or_else(|| {
            ApiError::new(
                ErrorCode::Unauthorized,
                "Open the wiki through Tailscale so it knows who you are.",
            )
        })
    }
}

/// Tailscale sends a name that is not ASCII as RFC 2047 "Q" words.
fn decode_words(text: &str) -> String {
    let mut result = String::new();
    let mut rest = text;
    while let Some((before, encoded)) = rest.split_once("=?utf-8?q?") {
        let Some((word, after)) = encoded.split_once("?=") else {
            break;
        };
        // Space between two encoded words is not part of the text.
        if result.is_empty() || !before.trim().is_empty() {
            result.push_str(before);
        }
        let percent = word.replace('%', "%25").replace('=', "%").replace('_', " ");
        result.push_str(&percent_encoding::percent_decode_str(&percent).decode_utf8_lossy());
        rest = after;
    }
    result.push_str(rest);
    result
}

#[cfg(test)]
mod tests {
    use super::decode_words;

    #[test]
    fn decodes_names_that_are_not_ascii() {
        assert_eq!(decode_words("Kit Smith"), "Kit Smith");
        assert_eq!(decode_words("=?utf-8?q?Ren=C3=A9e_O?="), "Renée O");
        assert_eq!(
            decode_words("=?utf-8?q?Ren=C3=A9e?= =?utf-8?q?_O?="),
            "Renée O"
        );
    }
}

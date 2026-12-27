mod attachment_type;
mod background;
mod create_page;
mod delete_page;
mod draft_key;
mod drafts;
mod history;
mod land;
mod move_page;
mod open_docs;
mod push_drafts;
mod read;
mod save_page;
mod uploads;

use std::{
    collections::HashMap,
    fs::File,
    path::PathBuf,
    sync::{Arc, RwLock},
};

use anyhow::Result;
use tokio::{
    sync::{Mutex, Notify},
    task::JoinHandle,
};

pub use attachment_type::AttachmentType;
pub use draft_key::{DraftKey, DraftTarget};
pub use uploads::Attachment;

use crate::{
    config::Config,
    git::{Git, checkout_main, load_config},
    identity::Identity,
    pages::Index,
};

#[derive(Clone)]
pub struct Wiki(Arc<Inner>);

struct Inner {
    git: Git,
    identity: Identity,
    repo_url: Option<String>,
    index: RwLock<Arc<Index>>,
    fetches: RwLock<FetchStatus>,
    writing: Mutex<()>,
    fetching: Mutex<Option<JoinHandle<Result<String>>>>,
    drafts_changed: Notify,
    pushing: Mutex<()>,
    pushed: RwLock<HashMap<String, String>>,
    uploads: Mutex<HashMap<PathBuf, String>>,
    _lock: File,
}

#[derive(Debug, Default, Clone)]
struct FetchStatus {
    last_success: Option<String>,
    last_error: Option<String>,
}

impl Wiki {
    pub async fn open(config: &Config) -> Result<Self> {
        let (git, lock) = open_docs::open_docs(config).await?;
        let tmp = git.state_dir().join("tmp");
        if tmp.exists() {
            std::fs::remove_dir_all(&tmp)?;
        }
        std::fs::create_dir_all(&tmp)?;

        let identity = Identity::load(config.identity, &git).await?;
        let origin = load_config(&git, "remote.origin.url").await?;
        // A host crash can empty files Git believes it wrote.
        checkout_main(&git, "refs/heads/main").await?;
        let head = git
            .call(["rev-parse", "--verify", "refs/heads/main^{commit}"])
            .text()
            .await?;
        let index = Index::load(&git, &head, None).await?;
        let wiki = Self(Arc::new(Inner {
            identity,
            repo_url: origin.as_deref().and_then(to_github_url),
            index: RwLock::new(Arc::new(index)),
            fetches: RwLock::default(),
            writing: Mutex::default(),
            fetching: Mutex::default(),
            drafts_changed: Notify::new(),
            pushing: Mutex::default(),
            pushed: RwLock::default(),
            uploads: Mutex::default(),
            _lock: lock,
            git,
        }));
        wiki.refresh().await;
        Ok(wiki)
    }

    pub fn identity(&self) -> &Identity {
        &self.0.identity
    }

    pub fn repo_url(&self) -> Option<String> {
        self.0.repo_url.clone()
    }

    fn index(&self) -> Arc<Index> {
        self.0.index.read().expect("index lock").clone()
    }

    fn git(&self) -> &Git {
        &self.0.git
    }
}

fn to_github_url(remote: &str) -> Option<String> {
    let path = match remote.split_once("://") {
        Some((_, rest)) => {
            let (authority, path) = rest.split_once('/')?;
            let host = authority.rsplit('@').next()?.split(':').next()?;
            host.eq_ignore_ascii_case("github.com").then_some(path)?
        }
        None => remote.strip_prefix("git@github.com:")?,
    };
    let path = path.trim_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    let (owner, name) = path.split_once('/')?;
    let is_name = |text: &str| {
        !text.is_empty()
            && text
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
    };
    (is_name(owner) && is_name(name)).then(|| format!("https://github.com/{owner}/{name}"))
}

#[cfg(test)]
mod tests {
    use super::to_github_url;

    #[test]
    fn only_github_remotes_have_an_address() {
        for remote in [
            "https://github.com/me/docs.git",
            "https://x-access-token:s3cret@github.com/me/docs",
            "git@github.com:me/docs.git",
            "ssh://git@github.com:22/me/docs.git",
        ] {
            assert_eq!(
                to_github_url(remote).as_deref(),
                Some("https://github.com/me/docs"),
                "{remote}"
            );
        }
        for remote in [
            "D:/repos/docs.git",
            "/srv/docs.git",
            "https://gitlab.com/me/docs.git",
            "https://github.com@evil.example/me/docs",
            "https://github.com/me",
        ] {
            assert_eq!(to_github_url(remote), None, "{remote}");
        }
    }
}

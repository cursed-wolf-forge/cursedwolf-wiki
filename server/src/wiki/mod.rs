mod attachment_type;
mod background;
mod create_page;
mod delete_page;
mod draft_key;
mod drafts;
mod history;
mod land;
mod move_page;
mod read;
mod save_page;
mod uploads;

use std::{
    collections::{HashMap, HashSet},
    fs::File,
    path::PathBuf,
    sync::{Arc, RwLock},
};

use anyhow::{Context, Result};
use tokio::sync::{Mutex, Notify};

pub use attachment_type::AttachmentType;
pub use draft_key::{DraftKey, DraftTarget};
pub use uploads::{Attachment, MAX_UPLOAD};

use crate::{
    config::Config,
    git::{Git, load_config, open_clone},
    identity::Identity,
    pages::Index,
};

/// The wiki: a clone of the docs repository and the only code that writes to it.
#[derive(Clone)]
pub struct Wiki(Arc<Inner>);

struct Inner {
    git: Git,
    identity: Identity,
    repo_url: Option<String>,
    index: RwLock<Arc<Index>>,
    fetches: RwLock<FetchStatus>,
    /// Held by whatever changes `main`, a draft ref or the working tree.
    writing: Mutex<()>,
    /// Held while draft branches travel, so that a fetch cannot prune a branch
    /// a push has just made. Never needed by a save.
    syncing_drafts: Mutex<()>,
    drafts_changed: Notify,
    /// Held while an upload takes its name. Caches the blob of each upload.
    uploads: Mutex<HashMap<PathBuf, String>>,
    /// Draft commits whose uploads are already on disk.
    restored: Mutex<HashSet<String>>,
    /// Keeps a second server off this clone.
    _lock: File,
}

#[derive(Debug, Default, Clone)]
struct FetchStatus {
    last_success: Option<String>,
    last_error: Option<String>,
}

impl Wiki {
    /// Opens the clone, or makes it. Works offline once a clone exists.
    pub async fn open(config: &Config) -> Result<Self> {
        let git = open_clone(&config.docs_dir, config.docs_remote.as_deref()).await?;
        let lock = File::create(git.state_dir().join("server.lock"))?;
        lock.try_lock()
            .context("another wiki server is using this clone")?;
        remove_stale_locks(&git)?;
        let tmp = git.state_dir().join("tmp");
        if tmp.exists() {
            std::fs::remove_dir_all(&tmp)?;
        }
        std::fs::create_dir_all(&tmp)?;

        let identity = Identity::load(config.identity, &git).await?;
        let origin = load_config(&git, "remote.origin.url").await?;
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
            syncing_drafts: Mutex::default(),
            drafts_changed: Notify::new(),
            uploads: Mutex::default(),
            restored: Mutex::default(),
            _lock: lock,
            git,
        }));
        wiki.refresh().await;
        wiki.restore_uploads().await?;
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

/// A server that died mid-write leaves Git's lock files behind. Nothing else
/// uses this clone, so none of them can belong to a running process.
fn remove_stale_locks(git: &Git) -> Result<()> {
    let git_dir = git.work_tree().join(".git");
    let mut locks: Vec<PathBuf> = ["index.lock", "HEAD.lock", "packed-refs.lock", "config.lock"]
        .iter()
        .map(|name| git_dir.join(name))
        .filter(|lock| lock.exists())
        .collect();
    let mut folders = vec![git_dir.join("refs")];
    while let Some(folder) = folders.pop() {
        for entry in std::fs::read_dir(folder)? {
            let path = entry?.path();
            if path.is_dir() {
                folders.push(path);
            } else if path
                .extension()
                .is_some_and(|extension| extension == "lock")
            {
                locks.push(path);
            }
        }
    }
    for lock in locks {
        tracing::warn!("removing a stale Git lock: {}", lock.display());
        std::fs::remove_file(lock)?;
    }
    Ok(())
}

/// The `https` address of a GitHub remote, without any credentials.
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

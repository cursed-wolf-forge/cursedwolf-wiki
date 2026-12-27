use std::sync::Arc;

use anyhow::Result;
use jiff::Timestamp;

use super::Wiki;
use crate::{
    api_types::ErrorCode,
    error::{ApiError, ApiResult},
    git::{
        Change, Push, RefUpdate, Signature, checkout_main, fetch_main, is_ancestor, push_main,
        update_refs, write_blob, write_commit,
    },
    identity::Person,
    pages::Index,
};

pub const PUSH_ATTEMPTS: usize = 5;

impl Wiki {
    /// Fetches `main` and adopts it. The caller holds the write lock.
    pub(super) async fn sync_main(&self) -> ApiResult<Arc<Index>> {
        let fetched = fetch_main(self.git()).await;
        {
            let mut fetches = self.0.fetches.write().expect("fetch lock");
            match &fetched {
                Ok(_) => {
                    fetches.last_success = Some(Timestamp::now().to_string());
                    fetches.last_error = None;
                }
                Err(error) => {
                    tracing::warn!("could not fetch main: {error:#}");
                    fetches.last_error = Some(format!("{error:#}"));
                }
            }
        }
        match fetched {
            Ok(remote) => Ok(self.adopt(&remote).await?),
            Err(_) => Err(ApiError::new(
                ErrorCode::PushFailed,
                "GitHub could not be reached, so nothing was saved.",
            )),
        }
    }

    /// Commits `changes` on top of `index`, pushes, and only then moves the
    /// local `main`. `None` when someone else pushed first. No change to the
    /// tree means no commit.
    pub(super) async fn land(
        &self,
        index: &Arc<Index>,
        person: &Person,
        changes: &[Change],
        message: &str,
    ) -> ApiResult<Option<Arc<Index>>> {
        let author = Signature {
            name: person.name.clone(),
            email: person.email.clone(),
            at: Timestamp::now(),
        };
        let commit = write_commit(self.git(), &index.head, changes, &author, message).await?;
        if !commit.changed {
            return Ok(Some(index.clone()));
        }
        let failure = match push_main(self.git(), &commit.sha).await {
            Ok(Push::Done) => return Ok(Some(self.adopt(&commit.sha).await?)),
            Ok(Push::Behind) => return Ok(None),
            Ok(Push::Failed(reason)) => reason,
            Err(error) => format!("{error:#}"),
        };
        tracing::warn!("could not push main: {failure}");
        // The connection can break after the remote accepted the commit.
        if let Ok(remote) = fetch_main(self.git()).await
            && is_ancestor(self.git(), &commit.sha, &remote).await?
        {
            return Ok(Some(self.adopt(&remote).await?));
        }
        Err(ApiError::new(
            ErrorCode::PushFailed,
            "GitHub did not accept the change, so nothing was saved.",
        ))
    }

    /// A change that gives a file this text and keeps its mode.
    pub(super) async fn put_text(&self, path: String, text: &str) -> Result<Change> {
        let index = self.index();
        let mode = index.files.get(&path).map(|file| file.mode.clone());
        Ok(Change::Put {
            mode: mode.unwrap_or_else(|| "100644".into()),
            blob: write_blob(self.git(), text).await?,
            path,
        })
    }

    /// Makes the local `main`, the working tree and the index equal a commit
    /// the remote has.
    async fn adopt(&self, commit: &str) -> Result<Arc<Index>> {
        let current = self.index();
        let git = self.git();
        let local = git
            .call(["rev-parse", "--verify", "refs/heads/main^{commit}"])
            .text()
            .await?;
        if current.head == commit && local == commit {
            return Ok(current);
        }
        if !is_ancestor(git, &local, commit).await? {
            tracing::warn!("main was rewritten on the remote; keeping {local} as a ref");
            let kept = RefUpdate::Set {
                name: format!("refs/wiki/replaced/{local}"),
                commit: local,
            };
            update_refs(git, &[kept]).await?;
        }
        let index = Arc::new(Index::load(git, commit, Some(&current)).await?);
        if let Err(error) = checkout_main(git, commit).await {
            // Pages are read from the index, and the next sync tries again.
            tracing::error!("could not update the working tree: {error:#}");
        }
        *self.0.index.write().expect("index lock") = index.clone();
        Ok(index)
    }
}

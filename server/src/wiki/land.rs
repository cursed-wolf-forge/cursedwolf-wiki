use std::{future::Future, sync::Arc, time::Duration};

use anyhow::{Context, Result};
use jiff::Timestamp;

use super::Wiki;
use crate::{
    api_types::ErrorCode,
    error::{ApiError, ApiResult},
    git::{
        Change, Push, RefUpdate, Signature, checkout_main, clear_leftovers, fetch_main,
        is_ancestor, push_main, update_refs, write_blob, write_commit,
    },
    identity::Person,
    pages::Index,
};

const PUSH_ATTEMPTS: usize = 5;
const LONGEST_FETCH_WAIT: Duration = Duration::from_secs(20);

pub(super) struct Plan<T> {
    pub changes: Vec<Change>,
    pub message: String,
    pub outcome: T,
}

impl Wiki {
    pub(super) async fn change_main<T, F>(
        &self,
        person: &Person,
        to_plan: impl Fn(Arc<Index>) -> F,
    ) -> ApiResult<T>
    where
        F: Future<Output = ApiResult<Plan<T>>>,
    {
        for _ in 0..PUSH_ATTEMPTS {
            let index = self.sync_main().await?;
            let plan = to_plan(index.clone()).await?;
            if self
                .land(&index, person, &plan.changes, &plan.message)
                .await?
            {
                return Ok(plan.outcome);
            }
        }
        Err(ApiError::new(
            ErrorCode::PushFailed,
            "Other changes kept arriving, so nothing was saved. Try again.",
        ))
    }

    pub(super) async fn sync_main(&self) -> ApiResult<Arc<Index>> {
        let fetched = self.fetch().await;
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
                "The latest pages could not be fetched from GitHub, so nothing was saved. Try again soon.",
            )),
        }
    }

    // A large fetch outlasts the wait of any one save, so it runs on its own and
    // the next save picks it up.
    async fn fetch(&self) -> Result<String> {
        let mut running = self.0.fetching.lock().await;
        if running.is_none() {
            clear_leftovers(self.git()).await?;
        }
        let fetch = running.get_or_insert_with(|| {
            let git = self.git().clone();
            tokio::spawn(async move { fetch_main(&git).await })
        });
        let fetched = tokio::time::timeout(LONGEST_FETCH_WAIT, fetch)
            .await
            .context("a fetch is still running")?;
        *running = None;
        fetched?
    }

    async fn land(
        &self,
        index: &Index,
        person: &Person,
        changes: &[Change],
        message: &str,
    ) -> ApiResult<bool> {
        let author = Signature {
            name: person.name.clone(),
            email: person.email.clone(),
            at: Timestamp::now(),
        };
        let commit = write_commit(self.git(), &index.head, changes, &author, message).await?;
        if !commit.changed {
            return Ok(true);
        }
        let failure = match push_main(self.git(), &commit.sha).await {
            Ok(Push::Done) => {
                self.adopt(&commit.sha).await?;
                return Ok(true);
            }
            Ok(Push::Behind) => return Ok(false),
            Ok(Push::Failed(reason)) => reason,
            Err(error) => format!("{error:#}"),
        };
        tracing::warn!("could not push main: {failure}");
        // The connection can break after GitHub accepted the commit.
        if let Ok(remote) = self.fetch().await
            && is_ancestor(self.git(), &commit.sha, &remote).await?
        {
            self.adopt(&remote).await?;
            return Ok(true);
        }
        Err(ApiError::new(
            ErrorCode::PushFailed,
            "GitHub did not accept the change, so nothing was saved.",
        ))
    }

    pub(super) async fn put_text(&self, path: String, text: &str) -> Result<Change> {
        let index = self.index();
        let mode = index.files.get(&path).map(|file| file.mode.clone());
        Ok(Change::Put {
            mode: mode.unwrap_or_else(|| "100644".into()),
            blob: write_blob(self.git(), text).await?,
            path,
        })
    }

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
            tracing::error!("the next sync will retry the working tree: {error:#}");
        }
        *self.0.index.write().expect("index lock") = index.clone();
        Ok(index)
    }
}

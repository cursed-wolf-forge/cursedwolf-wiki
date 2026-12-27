use std::time::Duration;

use anyhow::Result;

use super::{Wiki, drafts::DraftRefs};
use crate::git::{DraftPush, fetch_drafts, push_drafts, repack, update_refs};

const FETCH_EVERY: Duration = Duration::from_secs(60);
const TIDY_EVERY: Duration = Duration::from_secs(24 * 60 * 60);
/// Lets quick successive drafts travel as one push.
const PUSH_DELAY: Duration = Duration::from_secs(1);
const LONGEST_BACKOFF: Duration = Duration::from_secs(120);

impl Wiki {
    /// Starts the periodic fetch, the draft pusher and the daily tidy-up.
    pub fn start_background_work(&self) {
        let wiki = self.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(FETCH_EVERY).await;
                wiki.refresh().await;
                if let Err(error) = wiki.restore_uploads().await {
                    tracing::warn!("could not restore uploads: {error:#}");
                }
            }
        });
        let wiki = self.clone();
        tokio::spawn(async move { wiki.push_drafts_forever().await });
        let wiki = self.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(TIDY_EVERY).await;
                let tidied = match repack(wiki.git()).await {
                    Ok(()) => wiki.remove_unused_uploads().await,
                    Err(error) => Err(error),
                };
                if let Err(error) = tidied {
                    tracing::warn!("daily tidy-up failed: {error:#}");
                }
            }
        });
    }

    /// Lets a running write finish and gives unpushed drafts a last chance.
    pub async fn shut_down(&self) {
        let finish = async {
            drop(self.0.writing.lock().await);
            self.push_changed_drafts().await
        };
        match tokio::time::timeout(Duration::from_secs(8), finish).await {
            Ok(Ok(())) => {}
            Ok(Err(error)) => {
                tracing::warn!("drafts stay unpushed until the next start: {error:#}");
            }
            Err(_) => tracing::warn!("drafts stay unpushed until the next start: out of time"),
        }
    }

    /// Brings in what changed on the remote. Failures show in the health reply.
    pub async fn refresh(&self) {
        {
            let _writing = self.0.writing.lock().await;
            if self.sync_main().await.is_err() {
                return;
            }
        }
        let _syncing = self.0.syncing_drafts.lock().await;
        if let Err(error) = fetch_drafts(self.git()).await {
            tracing::warn!("could not fetch drafts: {error:#}");
        }
    }

    /// Makes the remote's draft branches match the ones here.
    pub async fn push_changed_drafts(&self) -> Result<()> {
        let _syncing = self.0.syncing_drafts.lock().await;
        let refs = self.load_draft_refs("").await?;
        let mut pushes = Vec::new();
        let mut settled = Vec::new();
        for (name, commit) in &refs.local {
            if refs.pushed.get(name) != Some(commit) {
                pushes.push(DraftPush {
                    branch: format!("drafts/{name}"),
                    commit: Some(commit.clone()),
                });
            }
            settled.push(DraftRefs::delete_local(name, commit));
        }
        for (name, commit) in &refs.discarded {
            if refs.pushed.contains_key(name) && !refs.local.contains_key(name) {
                pushes.push(DraftPush {
                    branch: format!("drafts/{name}"),
                    commit: None,
                });
            }
            settled.push(DraftRefs::delete_discarded(name, commit));
        }
        if !pushes.is_empty()
            && let Err(error) = push_drafts(self.git(), &pushes).await
        {
            // A branch may be gone already, which the next attempt has to know.
            let _ = fetch_drafts(self.git()).await;
            return Err(error);
        }
        // One by one: a draft written during the push keeps its ref, and only its.
        for update in settled {
            if let Err(error) = update_refs(self.git(), &[update]).await {
                tracing::debug!("a draft changed while it was pushed: {error:#}");
            }
        }
        Ok(())
    }

    async fn push_drafts_forever(&self) {
        let mut wait = PUSH_DELAY;
        loop {
            match self.push_changed_drafts().await {
                Ok(()) => {
                    wait = PUSH_DELAY;
                    self.0.drafts_changed.notified().await;
                }
                Err(error) => {
                    tracing::warn!("draft push will be retried: {error:#}");
                    wait = (wait * 2).min(LONGEST_BACKOFF);
                }
            }
            tokio::time::sleep(wait).await;
        }
    }
}

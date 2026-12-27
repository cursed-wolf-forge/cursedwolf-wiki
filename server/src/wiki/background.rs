use std::time::Duration;

use anyhow::Result;

use super::Wiki;
use crate::git::{push_drafts, repack};

const FETCH_EVERY: Duration = Duration::from_secs(60);
const TIDY_EVERY: Duration = Duration::from_secs(24 * 60 * 60);
const PUSH_DELAY: Duration = Duration::from_secs(1);
const LONGEST_BACKOFF: Duration = Duration::from_secs(120);

impl Wiki {
    pub fn start_background_work(&self) {
        let wiki = self.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(FETCH_EVERY).await;
                wiki.refresh().await;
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

    pub async fn shut_down(&self) {
        let finish = async {
            drop(self.0.writing.lock().await);
            self.push_drafts().await
        };
        match tokio::time::timeout(Duration::from_secs(8), finish).await {
            Ok(Ok(())) => {}
            Ok(Err(error)) => {
                tracing::warn!("drafts stay unpushed until the next start: {error:#}");
            }
            Err(_) => tracing::warn!("drafts stay unpushed until the next start: out of time"),
        }
    }

    pub async fn refresh(&self) {
        let _writing = self.0.writing.lock().await;
        // The failure is logged and shown by /api/health.
        let _ = self.sync_main().await;
    }

    pub async fn push_drafts(&self) -> Result<()> {
        push_drafts(self.git()).await
    }

    async fn push_drafts_forever(&self) {
        let mut wait = PUSH_DELAY;
        loop {
            match self.push_drafts().await {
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

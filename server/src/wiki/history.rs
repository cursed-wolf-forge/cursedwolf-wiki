use anyhow::{Context, Result};
use jiff::Timestamp;

use super::{Wiki, save_page::page_not_found};
use crate::{
    api_types::{History, HistoryEntry, PageVersion},
    error::{ApiError, ApiResult},
    git::{LogCommit, load_log, load_objects},
    pages::PagePath,
};

impl Wiki {
    /// The page's saved versions, newest first, following it through moves.
    pub async fn load_history(&self, path: &PagePath) -> ApiResult<History> {
        let versions = self.load_versions(path).await?;
        let versions = versions
            .into_iter()
            .map(|(commit, _)| {
                Ok(HistoryEntry {
                    at: Timestamp::from_second(commit.at)?.to_string(),
                    sha: commit.sha,
                    by: commit.by,
                    message: commit.message,
                })
            })
            .collect::<Result<_>>()?;
        Ok(History { versions })
    }

    pub async fn load_version(&self, path: &PagePath, sha: &str) -> ApiResult<PageVersion> {
        let versions = self.load_versions(path).await?;
        let (commit, file) = versions
            .into_iter()
            .find(|(commit, _)| commit.sha == sha)
            .ok_or_else(|| ApiError::not_found("This page has no such version."))?;
        let objects = load_objects(self.git(), &[format!("{sha}:{file}")]).await?;
        let bytes = objects.into_iter().flatten().next();
        let bytes = bytes.context("a listed version has no file")?;
        let at = Timestamp::from_second(commit.at).map_err(anyhow::Error::from)?;
        Ok(PageVersion {
            markdown: String::from_utf8_lossy(&bytes).into_owned(),
            at: at.to_string(),
            sha: commit.sha,
            by: commit.by,
        })
    }

    /// Each commit that touched the page, with the file's name at that commit.
    async fn load_versions(&self, path: &PagePath) -> ApiResult<Vec<(LogCommit, String)>> {
        let index = self.index();
        if !index.pages.contains_key(path) {
            return Err(page_not_found());
        }
        let mut file = path.file();
        let mut versions = Vec::new();
        for commit in load_log(self.git(), &index.head).await? {
            let Some(change) = commit.changes.iter().find(|change| change.path == file) else {
                continue;
            };
            if change.deleted {
                // An older page that had the same address.
                break;
            }
            let older = change.renamed_from.clone();
            versions.push((commit, file.clone()));
            file = older.unwrap_or(file);
        }
        Ok(versions)
    }
}

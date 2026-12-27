use super::{
    Wiki,
    land::PUSH_ATTEMPTS,
    save_page::{page_not_found, too_busy},
};
use crate::{
    error::{ApiError, ApiResult},
    git::Change,
    identity::Person,
    pages::{PagePath, is_within},
};

impl Wiki {
    /// Deletes a page and everything below it. Returns how many pages went.
    /// Drafts stay, so nobody loses text they had not saved.
    pub async fn delete_page(&self, person: &Person, path: &PagePath) -> ApiResult<usize> {
        if path.is_home() {
            return Err(ApiError::bad_request("The home page cannot be deleted."));
        }
        let within = |candidate: &str| is_within(candidate, path.as_str());
        let _writing = self.0.writing.lock().await;
        for _ in 0..PUSH_ATTEMPTS {
            let index = self.sync_main().await?;
            let page = index.pages.get(path).ok_or_else(page_not_found)?;
            let deleted = index.pages.keys().filter(|p| within(p.as_str())).count();
            let changes: Vec<Change> = index
                .files
                .keys()
                .filter(|file| within(file))
                .map(|file| Change::Remove { path: file.clone() })
                .collect();
            let message = format!("Delete {}", page.title);
            let landed = self.land(&index, person, &changes, &message).await?;
            if landed.is_some() {
                return Ok(deleted);
            }
        }
        Err(too_busy())
    }
}

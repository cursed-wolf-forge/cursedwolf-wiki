use super::{Wiki, land::Plan, save_page::page_not_found};
use crate::{
    error::{ApiError, ApiResult},
    git::Change,
    identity::Person,
    pages::{PagePath, is_within},
};

impl Wiki {
    pub async fn delete_page(&self, person: &Person, path: &PagePath) -> ApiResult<usize> {
        if path.is_home() {
            return Err(ApiError::bad_request("The home page cannot be deleted."));
        }
        let within = |candidate: &str| is_within(candidate, path.as_str());
        let _writing = self.0.writing.lock().await;
        self.change_main(person, |index| async move {
            let page = index.pages.get(path).ok_or_else(page_not_found)?;
            let files = index.files.keys().filter(|file| within(file));
            Ok(Plan {
                changes: files
                    .map(|file| Change::Remove { path: file.clone() })
                    .collect(),
                message: format!("Delete {}", page.title),
                outcome: index.pages.keys().filter(|p| within(p.as_str())).count(),
            })
        })
        .await
    }
}

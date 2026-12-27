use super::{DraftKey, DraftTarget, Wiki, drafts::check_sha, land::PUSH_ATTEMPTS};
use crate::{
    api_types::{ConflictData, CurrentPage, ErrorCode, SavePageReply, SavePageRequest},
    error::{ApiError, ApiResult},
    git::{Merge, load_objects, merge_text},
    identity::Person,
    pages::{PageEntry, PagePath, parse_front_matter},
};

impl Wiki {
    /// Commits a person's edit to `main`, merging it with newer changes.
    pub async fn save_page(
        &self,
        person: &Person,
        path: &PagePath,
        request: SavePageRequest,
    ) -> ApiResult<SavePageReply> {
        check_sha(&request.base_blob)?;
        let edited = request.markdown.replace("\r\n", "\n");
        let key = DraftKey {
            person: person.slug.clone(),
            target: DraftTarget::Page(path.clone()),
        };
        let _writing = self.0.writing.lock().await;
        for _ in 0..PUSH_ATTEMPTS {
            let index = self.sync_main().await?;
            let current = index.pages.get(path).ok_or_else(page_not_found)?;
            let merged = current.blob != request.base_blob;
            let markdown = match merged {
                true => self.merge(current, &request.base_blob, &edited).await?,
                false => edited.clone(),
            };
            let mut changes = self
                .to_upload_changes(&key, &markdown, &path.attachments_folder())
                .await?;
            // A page stored with CRLF is not changed by whoever opens it.
            let stored = current.markdown.as_ref();
            if stored.is_none_or(|stored| stored.replace("\r\n", "\n") != markdown) {
                changes.push(self.put_text(path.file(), &markdown).await?);
            }
            let message = match request.message.as_deref().map(str::trim) {
                Some(message) if !message.is_empty() => message.replace('\0', ""),
                _ => {
                    let title = parse_front_matter(&markdown).title;
                    format!("Update {}", title.as_ref().unwrap_or(&current.title))
                }
            };
            if self
                .land(&index, person, &changes, &message)
                .await?
                .is_none()
            {
                continue;
            }
            self.clear_draft(&key).await;
            let page = self.load_page(person, path).await?;
            return Ok(SavePageReply { page, merged });
        }
        Err(too_busy())
    }

    async fn merge(&self, current: &PageEntry, base: &str, edited: &str) -> ApiResult<String> {
        let stored = current.markdown.as_deref().ok_or_else(not_utf8)?;
        let current_text = stored.replace("\r\n", "\n");
        if current_text == edited {
            return Ok(current_text);
        }
        let base_object = load_objects(self.git(), &[format!("{base}^{{blob}}")]).await?;
        let base_text = base_object
            .into_iter()
            .flatten()
            .next()
            .and_then(|bytes| String::from_utf8(bytes).ok());
        if let Some(base_text) = &base_text {
            let base_text = base_text.replace("\r\n", "\n");
            let merged = merge_text(self.git(), &current_text, &base_text, edited).await?;
            if let Merge::Clean(text) = merged {
                return Ok(text);
            }
        }
        Err(ApiError::conflict(ConflictData {
            current: CurrentPage {
                markdown: stored.to_owned(),
                blob: current.blob.clone(),
                updated_at: current.updated_at.clone(),
                updated_by: current.updated_by.clone(),
            },
            base: base_text.unwrap_or_default(),
        }))
    }

    /// Clears up after a page landed. The page is safe by now, so a failure
    /// here leaves a stale draft rather than a failed save.
    pub(super) async fn clear_draft(&self, key: &DraftKey) {
        let cleared = match self.remove_draft(key).await {
            Ok(()) => self.remove_landed_uploads(key).await,
            Err(error) => Err(error),
        };
        if let Err(error) = cleared {
            tracing::error!("could not clear a saved draft: {error:#}");
        }
    }
}

pub(super) fn page_not_found() -> ApiError {
    ApiError::not_found("There is no page here.")
}

pub(super) fn not_utf8() -> ApiError {
    ApiError::bad_request("This page's file is not UTF-8 text, so the wiki cannot change it.")
}

pub(super) fn too_busy() -> ApiError {
    ApiError::new(
        ErrorCode::PushFailed,
        "Other changes kept arriving, so nothing was saved. Try again.",
    )
}

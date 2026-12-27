use super::{DraftKey, DraftTarget, Wiki, drafts::check_sha, land::Plan};
use crate::{
    api_types::{ConflictData, CurrentPage, ErrorCode, SavePageReply, SavePageRequest},
    error::{ApiError, ApiResult},
    git::{Merge, load_objects, merge_text},
    identity::Person,
    pages::{PageEntry, PagePath, parse_front_matter},
};

impl Wiki {
    pub async fn save_page(
        &self,
        person: &Person,
        path: &PagePath,
        request: SavePageRequest,
    ) -> ApiResult<SavePageReply> {
        check_sha(&request.base_blob)?;
        let edited = &request.markdown.replace("\r\n", "\n");
        let base_blob = &request.base_blob;
        let message = request.message.as_deref().unwrap_or_default().trim();
        let key = &DraftKey {
            person: person.slug.clone(),
            target: DraftTarget::Page(path.clone()),
        };
        let _writing = self.0.writing.lock().await;
        let merged = self
            .change_main(person, |index| async move {
                let current = index.pages.get(path).ok_or_else(page_not_found)?;
                let stored = current.markdown.as_deref().ok_or_else(not_utf8)?;
                let stored = stored.replace("\r\n", "\n");
                let merged = current.blob != *base_blob;
                let base = match merged {
                    true => self.load_base(base_blob).await?,
                    false => Some(stored.clone()),
                };
                let (placed, mut changes) = self
                    .place_uploads(&index, key, path, base.as_deref(), edited)
                    .await?;
                let renamed = placed != *edited;
                let markdown = match merged && placed != stored {
                    true => self.merge(current, &stored, base, &placed).await?,
                    false => placed,
                };
                if markdown != stored {
                    changes.push(self.put_text(path.file(), &markdown).await?);
                }
                let title = parse_front_matter(&markdown).title;
                Ok(Plan {
                    changes,
                    message: match message {
                        "" => format!("Update {}", title.as_ref().unwrap_or(&current.title)),
                        message => message.replace('\0', ""),
                    },
                    outcome: merged || renamed,
                })
            })
            .await?;
        self.clear_draft(key).await;
        let page = self.load_page(person, path).await?;
        Ok(SavePageReply { page, merged })
    }

    async fn load_base(&self, blob: &str) -> ApiResult<Option<String>> {
        let objects = load_objects(self.git(), &[format!("{blob}^{{blob}}")]).await?;
        let bytes = objects.into_iter().flatten().next();
        let text = bytes.and_then(|bytes| String::from_utf8(bytes).ok());
        Ok(text.map(|text| text.replace("\r\n", "\n")))
    }

    async fn merge(
        &self,
        current: &PageEntry,
        stored: &str,
        base: Option<String>,
        edited: &str,
    ) -> ApiResult<String> {
        if let Some(base) = &base
            && let Merge::Clean(text) = merge_text(self.git(), stored, base, edited).await?
        {
            return Ok(text);
        }
        Err(ApiError::conflict(ConflictData {
            current: CurrentPage {
                markdown: stored.to_owned(),
                blob: current.blob.clone(),
                updated_at: current.updated_at.clone(),
                updated_by: current.updated_by.clone(),
            },
            base: base.unwrap_or_default(),
        }))
    }

    pub(super) async fn clear_draft(&self, key: &DraftKey) {
        let cleared = match self.remove_draft(key).await {
            Ok(()) => self.remove_landed_uploads(key).await,
            Err(error) => Err(error),
        };
        if let Err(error) = cleared {
            tracing::error!("the page is saved but its draft remains: {error:#}");
        }
    }
}

pub(super) fn page_not_found() -> ApiError {
    ApiError::not_found("There is no page here.")
}

pub(super) fn not_utf8() -> ApiError {
    ApiError::new(
        ErrorCode::NotUtf8,
        "This page's file is not UTF-8 text, so the wiki cannot open or change it. Fix the file on GitHub.",
    )
}

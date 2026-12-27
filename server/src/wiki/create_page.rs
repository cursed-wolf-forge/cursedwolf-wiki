use super::{
    DraftKey, DraftTarget, Wiki,
    land::PUSH_ATTEMPTS,
    save_page::{page_not_found, too_busy},
};
use crate::{
    api_types::{CreatePageRequest, Page},
    error::{ApiError, ApiResult},
    identity::Person,
    pages::{Index, PagePath, set_title, to_free_name, to_slug},
};

/// Top-level addresses the server itself answers.
const RESERVED: [&str; 2] = ["api", "files"];

impl Wiki {
    pub async fn create_page(
        &self,
        person: &Person,
        request: CreatePageRequest,
    ) -> ApiResult<Page> {
        let title = parse_title(&request.title)?;
        let markdown = set_title(&request.markdown.replace("\r\n", "\n"), &title)
            .ok_or_else(|| ApiError::bad_request("The page's front matter is not valid."))?;
        let draft = request.draft_id.map(|id| DraftKey {
            person: person.slug.clone(),
            target: DraftTarget::New(id),
        });
        let _writing = self.0.writing.lock().await;
        for _ in 0..PUSH_ATTEMPTS {
            let index = self.sync_main().await?;
            if !index.pages.contains_key(&request.parent) {
                return Err(page_not_found());
            }
            let path = to_free_child(&index, &request.parent, &to_slug(&title, "page"), None)?;
            let mut changes = vec![self.put_text(path.file(), &markdown).await?];
            if let Some(draft) = &draft {
                let folder = path.attachments_folder();
                changes.extend(self.to_upload_changes(draft, &markdown, &folder).await?);
            }
            let message = format!("Create {title}");
            if self
                .land(&index, person, &changes, &message)
                .await?
                .is_none()
            {
                continue;
            }
            if let Some(draft) = &draft {
                self.clear_draft(draft).await;
            }
            return self.load_page(person, &path).await;
        }
        Err(too_busy())
    }
}

/// A title fit for a heading, a commit message and front matter.
pub(super) fn parse_title(title: &str) -> ApiResult<String> {
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    if title.is_empty() || title.len() > 300 || title.contains(char::is_control) {
        return Err(ApiError::bad_request(
            "A page needs a title of at most 300 characters.",
        ));
    }
    Ok(title)
}

/// Where a page with this slug can go under `parent`. `own` is the page's
/// present place, which it may keep.
pub(super) fn to_free_child(
    index: &Index,
    parent: &PagePath,
    slug: &str,
    own: Option<&PagePath>,
) -> ApiResult<PagePath> {
    let slug = to_free_name(slug, |slug| {
        let path = parent.child(slug);
        let reserved = parent.is_home() && RESERVED.contains(&slug);
        reserved || (own != Some(&path) && index.is_taken(path.as_str()))
    });
    PagePath::parse(parent.child(&slug).as_str())
        .ok_or_else(|| ApiError::bad_request("Pages cannot be nested this deeply."))
}

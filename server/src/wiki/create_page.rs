use super::{DraftKey, DraftTarget, Wiki, land::Plan, save_page::page_not_found};
use crate::{
    api_types::{CreatePageRequest, Page},
    error::{ApiError, ApiResult},
    identity::Person,
    pages::{Index, PagePath, is_within, set_title, to_free_name, to_slug},
};

const RESERVED: [&str; 2] = ["api", "files"];

impl Wiki {
    pub async fn create_page(
        &self,
        person: &Person,
        request: CreatePageRequest,
    ) -> ApiResult<Page> {
        let title = &parse_title(&request.title)?;
        let markdown = &set_title(&request.markdown.replace("\r\n", "\n"), title)
            .ok_or_else(|| ApiError::bad_request("The page's front matter is not valid."))?;
        let parent = &request.parent;
        let draft = &request.draft_id.map(|id| DraftKey {
            person: person.slug.clone(),
            target: DraftTarget::New(id),
        });
        let _writing = self.0.writing.lock().await;
        let drafts = &self.load_draft_pages().await?;
        let path = self
            .change_main(person, |index| async move {
                if !index.pages.contains_key(parent) {
                    return Err(page_not_found());
                }
                let path = to_free_child(&index, drafts, parent, &to_slug(title, "page"), None)?;
                let mut changes = vec![self.put_text(path.file(), markdown).await?];
                if let Some(draft) = draft {
                    let placed = self.place_uploads(&index, draft, &path, None, markdown);
                    changes.extend(placed.await?.1);
                }
                Ok(Plan {
                    changes,
                    message: format!("Create {title}"),
                    outcome: path,
                })
            })
            .await?;
        if let Some(draft) = draft {
            self.clear_draft(draft).await;
        }
        self.load_page(person, &path).await
    }
}

pub(super) fn parse_title(title: &str) -> ApiResult<String> {
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    if title.is_empty() || title.len() > 300 || title.contains(char::is_control) {
        return Err(ApiError::bad_request(
            "A page needs a title of at most 300 characters.",
        ));
    }
    Ok(title)
}

pub(super) fn to_free_child(
    index: &Index,
    drafts: &[PagePath],
    parent: &PagePath,
    slug: &str,
    own: Option<&PagePath>,
) -> ApiResult<PagePath> {
    let slug = to_free_name(slug, |slug| {
        let path = parent.child(slug);
        let reserved = parent.is_home() && RESERVED.contains(&slug);
        let has_draft = || {
            let mut drafts = drafts.iter();
            drafts.any(|draft| is_within(draft.as_str(), path.as_str()))
        };
        reserved || (own != Some(&path) && (index.is_taken(path.as_str()) || has_draft()))
    });
    PagePath::parse(parent.child(&slug).as_str())
        .ok_or_else(|| ApiError::bad_request("Pages cannot be nested this deeply."))
}

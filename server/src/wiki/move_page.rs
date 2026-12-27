use std::collections::BTreeMap;

use super::{
    Wiki,
    create_page::{parse_title, to_free_child},
    drafts::to_moved_file,
    land::Plan,
    save_page::{not_utf8, page_not_found},
};
use crate::{
    api_types::{MovePageReply, MovePageRequest},
    error::{ApiError, ApiResult},
    git::{Change, MOVED},
    identity::Person,
    pages::{
        Index, PagePath, SiblingKey, is_within, rewrite_links, set_order, set_title, to_new_orders,
        to_slug,
    },
};

struct MovePlan {
    path: PagePath,
    texts: BTreeMap<PagePath, String>,
    links_updated: usize,
    message: String,
}

impl Wiki {
    pub async fn move_page(
        &self,
        person: &Person,
        path: &PagePath,
        request: MovePageRequest,
    ) -> ApiResult<MovePageReply> {
        let title = request.title.as_deref().map(parse_title).transpose()?;
        if path.is_home() {
            return Err(ApiError::bad_request("The home page cannot be moved."));
        }
        if is_within(request.parent.as_str(), path.as_str()) {
            return Err(ApiError::bad_request("A page cannot go under itself."));
        }
        let title = title.as_deref();
        let (parent, order) = (&request.parent, request.order);
        let _writing = self.0.writing.lock().await;
        let drafts = &self.load_draft_pages().await?;
        let (new_path, links_updated) = self
            .change_main(person, |index| async move {
                let plan = to_plan(&index, drafts, path, parent, title, order)?;
                Ok(Plan {
                    changes: self.to_move_changes(&index, path, &plan).await?,
                    message: plan.message,
                    outcome: (plan.path, plan.links_updated),
                })
            })
            .await?;
        if new_path != *path
            && let Err(error) = self.move_drafts(path, &new_path).await
        {
            tracing::error!("the page moved but a draft of it did not: {error:#}");
        }
        Ok(MovePageReply {
            page: self.load_page(person, &new_path).await?,
            links_updated,
        })
    }

    async fn to_move_changes(
        &self,
        index: &Index,
        from: &PagePath,
        plan: &MovePlan,
    ) -> ApiResult<Vec<Change>> {
        let mut changes = Vec::new();
        if plan.path != *from {
            for (file, entry) in &index.files {
                if is_within(file, from.as_str()) {
                    changes.push(Change::Remove { path: file.clone() });
                    changes.push(Change::Put {
                        path: to_moved_file(file, from, &plan.path),
                        mode: entry.mode.clone(),
                        blob: entry.blob.clone(),
                    });
                }
            }
        }
        // Git takes the last entry for a path, so these replace the plain moves.
        for (path, text) in &plan.texts {
            changes.push(self.put_text(path.file(), text).await?);
        }
        Ok(changes)
    }
}

fn to_plan(
    index: &Index,
    drafts: &[PagePath],
    path: &PagePath,
    parent: &PagePath,
    title: Option<&str>,
    position: Option<u32>,
) -> ApiResult<MovePlan> {
    let page = index.pages.get(path).ok_or_else(page_not_found)?;
    page.markdown.as_ref().ok_or_else(not_utf8)?;
    let parent_page = index.pages.get(parent).ok_or_else(page_not_found)?;
    let title = title.filter(|title| *title != page.title);
    let slug = match title {
        Some(title) => to_slug(title, "page"),
        None => path.slug().to_owned(),
    };
    let new_path = to_free_child(index, drafts, parent, &slug, Some(path))?;
    let mut moved = index
        .pages
        .keys()
        .filter_map(|old| old.moved(path, &new_path));
    if moved.any(|new| PagePath::parse(new.as_str()).is_none()) {
        return Err(ApiError::bad_request(
            "A page below this one would be nested too deeply there.",
        ));
    }
    let to_new_path = |old: &PagePath| old.moved(path, &new_path).unwrap_or_else(|| old.clone());

    let mut texts = BTreeMap::new();
    let mut links_updated = 0;
    for (old, entry) in &index.pages {
        let Some(markdown) = &entry.markdown else {
            continue;
        };
        let new = to_new_path(old);
        let to_new = |target: &str| to_moved_file(target, path, &new_path);
        let (text, count) = rewrite_links(markdown, old.as_str(), new.as_str(), to_new);
        if count > 0 {
            links_updated += count;
            texts.insert(new, text);
        }
    }

    let mut edit = |old: &PagePath, change: &dyn Fn(&str) -> Option<String>| {
        let entry = &index.pages[old];
        let new = to_new_path(old);
        let text = match texts.get(&new) {
            Some(text) => text.as_str(),
            None => entry.markdown.as_deref().ok_or_else(not_utf8)?,
        };
        let edited = change(text).ok_or_else(|| {
            ApiError::bad_request(format!(
                "The front matter of \"{}\" is not valid, so it cannot be changed.",
                entry.title
            ))
        })?;
        texts.insert(new, edited);
        Ok::<_, ApiError>(())
    };
    if let Some(title) = title {
        edit(path, &|text| set_title(text, title))?;
    }
    let new_title = title.unwrap_or(&page.title);
    if let Some(position) = position {
        let mut siblings = index.sorted_children(parent);
        siblings.retain(|sibling| sibling.path != *path);
        let moved = SiblingKey {
            order: page.order,
            title: new_title.to_owned(),
            path: path.clone(),
        };
        for (sibling, order) in to_new_orders(&siblings, &moved, position as usize) {
            edit(&sibling, &|text| set_order(text, order))?;
        }
    }

    let mut message = if Some(parent) != path.parent().as_ref() {
        format!("Move {new_title} to {}", parent_page.title)
    } else if title.is_some() {
        format!("Rename {} to {new_title}", page.title)
    } else {
        format!("Reorder {new_title}")
    };
    if new_path != *path {
        message.push_str(&format!("\n\n{MOVED}: /{path} /{new_path}\n"));
    }
    Ok(MovePlan {
        path: new_path,
        texts,
        links_updated,
        message,
    })
}

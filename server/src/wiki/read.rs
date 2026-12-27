use super::{DraftKey, DraftTarget, Wiki, save_page::page_not_found};
use crate::{
    api_types::{Health, Page, SearchIndex, SearchPage, Tree, TreePage},
    error::ApiResult,
    identity::Person,
    pages::{Index, PagePath, SiblingKey},
};

impl Wiki {
    /// Every page, parents before children and siblings in display order.
    pub fn to_tree(&self) -> Tree {
        let index = self.index();
        let pages = to_display_order(&index)
            .into_iter()
            .map(|path| {
                let page = &index.pages[path];
                TreePage {
                    path: path.as_str().to_owned(),
                    title: page.title.clone(),
                    order: page.order,
                    empty: page.empty,
                    updated_at: page.updated_at.clone(),
                    updated_by: page.updated_by.clone(),
                }
            })
            .collect();
        Tree {
            head: index.head.clone(),
            pages,
        }
    }

    pub fn to_search_index(&self) -> SearchIndex {
        let index = self.index();
        let pages = index
            .pages
            .iter()
            .map(|(path, page)| SearchPage {
                path: path.as_str().to_owned(),
                title: page.title.clone(),
                markdown: page.markdown.as_deref().unwrap_or_default().to_owned(),
            })
            .collect();
        SearchIndex {
            head: index.head.clone(),
            pages,
        }
    }

    pub fn to_health(&self) -> Health {
        let fetches = self.0.fetches.read().expect("fetch lock").clone();
        Health {
            ok: true,
            head: self.index().head.clone(),
            last_fetch_at: fetches.last_success,
            last_fetch_error: fetches.last_error,
        }
    }

    pub async fn load_page(&self, person: &Person, path: &PagePath) -> ApiResult<Page> {
        let index = self.index();
        let page = index.pages.get(path).ok_or_else(page_not_found)?;
        let key = DraftKey {
            person: person.slug.clone(),
            target: DraftTarget::Page(path.clone()),
        };
        Ok(Page {
            path: path.as_str().to_owned(),
            title: page.title.clone(),
            markdown: page.markdown.as_deref().unwrap_or_default().to_owned(),
            blob: page.blob.clone(),
            updated_at: page.updated_at.clone(),
            updated_by: page.updated_by.clone(),
            draft: self.load_draft(&key).await?,
        })
    }
}

fn to_display_order(index: &Index) -> Vec<&PagePath> {
    let mut paths: Vec<&PagePath> = index.pages.keys().collect();
    paths.sort_by_cached_key(|path| {
        // A folder without a page of its own still groups what is below it.
        let to_key = |page: PagePath| {
            index.sibling_key(&page).unwrap_or_else(|| SiblingKey {
                order: None,
                title: page.slug().to_owned(),
                path: page,
            })
        };
        let lineage = std::iter::successors(Some((*path).clone()), PagePath::parent);
        let mut keys: Vec<SiblingKey> = lineage.map(to_key).collect();
        keys.reverse();
        keys
    });
    paths
}

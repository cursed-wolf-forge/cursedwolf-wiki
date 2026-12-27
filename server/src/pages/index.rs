use std::{
    collections::{BTreeMap, HashMap},
    sync::Arc,
};

use anyhow::{Context, Result};
use jiff::Timestamp;

use super::{PagePath, SiblingKey, is_within, parse_front_matter};
use crate::git::{Git, TreeFile, is_ancestor, load_files, load_log, load_objects};

/// Everything known about one commit of `main`. Never changed once built.
#[derive(Debug)]
pub struct Index {
    pub head: String,
    /// Every file in the repository.
    pub files: BTreeMap<String, TreeFile>,
    pub pages: BTreeMap<PagePath, PageEntry>,
}

#[derive(Debug, Clone)]
pub struct PageEntry {
    pub title: String,
    pub order: Option<i64>,
    pub empty: bool,
    /// `None` when the file is not UTF-8.
    pub markdown: Option<Arc<str>>,
    pub blob: String,
    pub updated_at: String,
    pub updated_by: String,
}

impl Index {
    /// Reads a commit, reusing what `previous` already knows.
    pub async fn load(git: &Git, head: &str, previous: Option<&Index>) -> Result<Self> {
        let files = load_files(git, head, "").await?;
        let paths: Vec<(PagePath, &str)> = files
            .iter()
            .filter_map(|(file, entry)| Some((PagePath::of_file(file)?, entry.blob.as_str())))
            .collect();

        let mut texts: HashMap<&str, Option<Arc<str>>> = previous
            .into_iter()
            .flat_map(|index| index.pages.values())
            .map(|page| (page.blob.as_str(), page.markdown.clone()))
            .collect();
        let missing: Vec<String> = paths
            .iter()
            .filter(|(_, blob)| !texts.contains_key(blob))
            .map(|(_, blob)| (*blob).to_owned())
            .collect();
        let loaded = load_objects(git, &missing).await?;
        for (blob, bytes) in missing.iter().zip(loaded) {
            let bytes = bytes.with_context(|| format!("page blob {blob} is missing"))?;
            texts.insert(blob, String::from_utf8(bytes).ok().map(Arc::from));
        }

        let edits =
            load_last_edits(git, head, previous, paths.iter().map(|(path, _)| path)).await?;
        let mut pages = BTreeMap::new();
        for (path, blob) in &paths {
            let markdown = texts[blob].clone();
            let text = markdown.as_deref().unwrap_or_default();
            let front = parse_front_matter(text);
            let (updated_at, updated_by) = edits[path].clone();
            let entry = PageEntry {
                title: front.title.unwrap_or_else(|| to_title(path)),
                order: front.order,
                empty: markdown.is_some() && text[front.body..].trim().is_empty(),
                markdown,
                blob: (*blob).to_owned(),
                updated_at,
                updated_by,
            };
            pages.insert(path.clone(), entry);
        }
        Ok(Self {
            head: head.to_owned(),
            files,
            pages,
        })
    }

    /// Whether anything is at or below a folder path, whatever its case.
    pub fn is_taken(&self, folder: &str) -> bool {
        self.files
            .keys()
            .any(|file| is_within(&file.to_lowercase(), folder))
    }

    pub fn sibling_key(&self, path: &PagePath) -> Option<SiblingKey> {
        let page = self.pages.get(path)?;
        Some(SiblingKey {
            order: page.order,
            title: page.title.clone(),
            path: path.clone(),
        })
    }

    pub fn sorted_children(&self, parent: &PagePath) -> Vec<SiblingKey> {
        let mut children: Vec<SiblingKey> = self
            .pages
            .keys()
            .filter(|path| path.parent().as_ref() == Some(parent))
            .filter_map(|path| self.sibling_key(path))
            .collect();
        children.sort();
        children
    }
}

type LastEdit = (String, String);

/// Who last changed each page and when. A rename that kept the content is not a
/// change. Reads only the commits `previous` has not seen, when it can.
async fn load_last_edits<'a>(
    git: &Git,
    head: &str,
    previous: Option<&Index>,
    pages: impl Iterator<Item = &'a PagePath>,
) -> Result<HashMap<PagePath, LastEdit>> {
    let previous = match previous {
        Some(index) if is_ancestor(git, &index.head, head).await? => Some(index),
        _ => None,
    };
    let range = match previous {
        Some(index) => format!("{}..{head}", index.head),
        None => head.to_owned(),
    };
    // From a file's name at the commit being read to the page it is today.
    let mut unresolved: HashMap<String, PagePath> =
        pages.map(|page| (page.file(), page.clone())).collect();
    let mut edits = HashMap::new();
    let log = load_log(git, &range).await?;
    for commit in &log {
        let mut renamed = Vec::new();
        for change in &commit.changes {
            let Some(page) = unresolved.remove(&change.path) else {
                continue;
            };
            match &change.renamed_from {
                Some(from) if change.same_content => renamed.push((from.clone(), page)),
                _ => {
                    edits.insert(page, (to_iso(commit.at)?, commit.by.clone()));
                }
            }
        }
        unresolved.extend(renamed);
        if unresolved.is_empty() {
            break;
        }
    }
    if unresolved.is_empty() {
        return Ok(edits);
    }
    // What is left was last changed before this range, or only by a merge commit.
    let (at, by) = load_commit_edit(git, head).await?;
    for (file, page) in unresolved {
        let known = previous
            .zip(PagePath::of_file(&file))
            .and_then(|(index, old)| index.pages.get(&old));
        let edit = match known {
            Some(entry) => (entry.updated_at.clone(), entry.updated_by.clone()),
            None => (at.clone(), by.clone()),
        };
        edits.insert(page, edit);
    }
    Ok(edits)
}

async fn load_commit_edit(git: &Git, commit: &str) -> Result<LastEdit> {
    let line = git
        .call(["show", "--no-patch", "--format=%at %an", commit])
        .text()
        .await?;
    let (at, by) = line.split_once(' ').context("bad git show output")?;
    Ok((to_iso(at.parse()?)?, by.to_owned()))
}

fn to_iso(seconds: i64) -> Result<String> {
    Ok(Timestamp::from_second(seconds)?.to_string())
}

fn to_title(path: &PagePath) -> String {
    if path.is_home() {
        return "Home".to_owned();
    }
    let words = path.slug().replace('-', " ");
    let mut letters = words.chars();
    letters
        .next()
        .map(|first| first.to_uppercase().chain(letters).collect())
        .unwrap_or_default()
}

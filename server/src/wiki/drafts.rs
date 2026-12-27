use std::collections::{BTreeMap, BTreeSet};

use anyhow::{Context, Result};
use jiff::Timestamp;

use super::{DraftKey, DraftTarget, Wiki};
use crate::{
    api_types::{Draft, DraftList, DraftSummary, SaveDraftRequest},
    error::{ApiError, ApiResult},
    git::{
        RefUpdate, Signature, find_commit_with_blob, load_objects, load_refs, update_refs,
        write_commit,
    },
    identity::Person,
    pages::{PagePath, is_within, parse_front_matter, rewrite_links},
};

/// Drafts not yet pushed. Removed once the remote has them.
const LOCAL: &str = "refs/heads/drafts/";
/// Drafts the remote has.
const PUSHED: &str = "refs/remotes/origin/drafts/";
/// Drafts discarded here whose branch the remote may still have.
const DISCARDED: &str = "refs/wiki/discarded/";

const BASE_BLOB: &str = "Wiki-Base-Blob: ";
const PARENT: &str = "Wiki-Parent: /";

/// What a draft's commit holds.
struct DraftCommit {
    markdown: String,
    base_blob: Option<String>,
    parent: Option<PagePath>,
    author: Signature,
}

/// Every draft ref, by draft name.
#[derive(Debug, Default)]
pub(super) struct DraftRefs {
    pub local: BTreeMap<String, String>,
    pub pushed: BTreeMap<String, String>,
    pub discarded: BTreeMap<String, String>,
}

impl DraftRefs {
    fn commit(&self, name: &str) -> Option<&String> {
        let pushed = || self.pushed.get(name);
        let discarded = self.discarded.contains_key(name);
        self.local
            .get(name)
            .or_else(|| pushed().filter(|_| !discarded))
    }

    /// Drafts that exist, each with its commit.
    pub fn live(&self) -> Vec<(DraftKey, &String)> {
        let names: BTreeSet<&String> = self.local.keys().chain(self.pushed.keys()).collect();
        names
            .into_iter()
            .filter_map(|name| Some((DraftKey::from_name(name)?, self.commit(name)?)))
            .collect()
    }

    pub fn delete_local(name: &str, commit: &str) -> RefUpdate {
        RefUpdate::Delete {
            name: format!("{LOCAL}{name}"),
            commit: commit.to_owned(),
        }
    }

    pub fn delete_discarded(name: &str, commit: &str) -> RefUpdate {
        RefUpdate::Delete {
            name: format!("{DISCARDED}{name}"),
            commit: commit.to_owned(),
        }
    }
}

impl Wiki {
    /// The person's drafts, newest first.
    pub async fn load_draft_list(&self, person: &Person) -> ApiResult<DraftList> {
        let refs = self.load_draft_refs(&person.slug).await?;
        let index = self.index();
        let mut drafts = Vec::new();
        for (key, commit) in refs.live() {
            let (_, draft) = self.load_draft_commit(&key, commit).await?;
            let title = parse_front_matter(&draft.markdown).title;
            let (path, draft_id, page_title) = match &key.target {
                DraftTarget::Page(path) => (
                    Some(path.as_str().to_owned()),
                    None,
                    index.pages.get(path).map(|page| page.title.clone()),
                ),
                DraftTarget::New(id) => (None, Some(id.as_str().to_owned()), None),
            };
            drafts.push(DraftSummary {
                path,
                draft_id,
                title: title.or(page_title).unwrap_or_else(|| "Untitled".into()),
                saved_at: draft.author.at.to_string(),
            });
        }
        drafts.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
        Ok(DraftList { drafts })
    }

    pub async fn load_draft(&self, key: &DraftKey) -> Result<Option<Draft>> {
        let name = key.name();
        let refs = self.load_draft_refs(&name).await?;
        let Some(commit) = refs.commit(&name) else {
            return Ok(None);
        };
        let (_, draft) = self.load_draft_commit(key, commit).await?;
        Ok(Some(Draft {
            markdown: draft.markdown,
            base_blob: draft.base_blob,
            parent: draft.parent.map(|parent| parent.as_str().to_owned()),
            saved_at: draft.author.at.to_string(),
            pushed: refs.pushed.get(&name) == Some(commit),
        }))
    }

    /// Replaces the person's draft. Returns when it was saved.
    pub async fn save_draft(
        &self,
        person: &Person,
        key: &DraftKey,
        request: SaveDraftRequest,
    ) -> ApiResult<String> {
        if let Some(blob) = &request.base_blob {
            check_sha(blob)?;
        }
        // Git keeps whole seconds.
        let now = Timestamp::from_second(Timestamp::now().as_second());
        let now = now.map_err(anyhow::Error::from)?;
        let draft = DraftCommit {
            markdown: request.markdown.replace("\r\n", "\n"),
            base_blob: request.base_blob,
            parent: request.parent,
            author: Signature {
                name: person.name.clone(),
                email: person.email.clone(),
                at: now,
            },
        };
        let _writing = self.0.writing.lock().await;
        match self.is_saved_text(key, &draft.markdown) {
            true => self.remove_draft(key).await?,
            false => self.write_draft(key, draft).await?,
        }
        Ok(now.to_string())
    }

    /// Removes the person's draft and its uploads.
    pub async fn discard_draft(&self, key: &DraftKey) -> ApiResult<()> {
        let _writing = self.0.writing.lock().await;
        self.remove_draft(key).await?;
        self.remove_uploads(key).await?;
        Ok(())
    }

    /// Deletes the draft here, and on the remote in the background.
    pub(super) async fn remove_draft(&self, key: &DraftKey) -> Result<()> {
        let name = key.name();
        let refs = self.load_draft_refs(&name).await?;
        let Some(commit) = refs.commit(&name) else {
            return Ok(());
        };
        let mut updates = vec![RefUpdate::Set {
            name: format!("{DISCARDED}{name}"),
            commit: commit.clone(),
        }];
        if let Some(local) = refs.local.get(&name) {
            updates.push(DraftRefs::delete_local(&name, local));
        }
        update_refs(self.git(), &updates).await?;
        self.0.drafts_changed.notify_one();
        Ok(())
    }

    /// Moves everyone's drafts along with the pages they are of.
    pub(super) async fn move_drafts(&self, from: &PagePath, to: &PagePath) -> Result<()> {
        let refs = self.load_draft_refs("").await?;
        for (key, commit) in refs.live() {
            let (_, mut draft) = self.load_draft_commit(&key, commit).await?;
            match &key.target {
                DraftTarget::Page(path) => {
                    let Some(new_path) = path.moved(from, to) else {
                        continue;
                    };
                    let to_new = |target: &str| to_moved_file(target, from, to);
                    let (folder, new_folder) = (path.as_str(), new_path.as_str());
                    draft.markdown = rewrite_links(&draft.markdown, folder, new_folder, to_new).0;
                    let new_key = DraftKey {
                        person: key.person.clone(),
                        target: DraftTarget::Page(new_path),
                    };
                    self.move_uploads(&key, &new_key).await?;
                    self.write_draft(&new_key, draft).await?;
                    self.remove_draft(&key).await?;
                }
                DraftTarget::New(_) => {
                    let parent = draft.parent.as_ref();
                    if let Some(new_parent) = parent.and_then(|parent| parent.moved(from, to)) {
                        draft.parent = Some(new_parent);
                        self.write_draft(&key, draft).await?;
                    }
                }
            }
        }
        Ok(())
    }

    /// Refs of drafts whose name is `prefix` or below it.
    pub(super) async fn load_draft_refs(&self, prefix: &str) -> Result<DraftRefs> {
        let patterns = [LOCAL, PUSHED, DISCARDED].map(|root| format!("{root}{prefix}"));
        let mut found = DraftRefs::default();
        for (full_name, commit) in load_refs(self.git(), &patterns).await? {
            let roots = [
                (LOCAL, &mut found.local),
                (PUSHED, &mut found.pushed),
                (DISCARDED, &mut found.discarded),
            ];
            for (root, refs) in roots {
                if let Some(name) = full_name.strip_prefix(root) {
                    refs.insert(name.to_owned(), commit.clone());
                }
            }
        }
        Ok(found)
    }

    /// Reads a draft, with the `main` commit it sits on.
    async fn load_draft_commit(
        &self,
        key: &DraftKey,
        commit: &str,
    ) -> Result<(String, DraftCommit)> {
        let names = [commit.to_owned(), format!("{commit}:{}", key.file())];
        let mut objects = load_objects(self.git(), &names)
            .await?
            .into_iter()
            .flatten();
        let incomplete = || format!("draft {} is incomplete", key.name());
        let header = objects.next().with_context(incomplete)?;
        let header = String::from_utf8_lossy(&header);
        let markdown = String::from_utf8(objects.next().with_context(incomplete)?)?;

        let field = |name: &str| header.lines().find_map(|line| line.strip_prefix(name));
        let author = field("author ").with_context(incomplete)?;
        let (person, at) = author.rsplit_once("> ").with_context(incomplete)?;
        let (name, email) = person.split_once(" <").with_context(incomplete)?;
        let seconds = at.split(' ').next().with_context(incomplete)?;
        let base = field("parent ").with_context(incomplete)?;
        let draft = DraftCommit {
            markdown,
            base_blob: field(BASE_BLOB).map(str::to_owned),
            parent: field(PARENT).and_then(PagePath::parse),
            author: Signature {
                name: name.to_owned(),
                email: email.to_owned(),
                at: Timestamp::from_second(seconds.parse()?)?,
            },
        };
        Ok((base.to_owned(), draft))
    }

    async fn write_draft(&self, key: &DraftKey, draft: DraftCommit) -> Result<()> {
        let name = key.name();
        let refs = self.load_draft_refs(&name).await?;
        let base = self.find_base(key, &draft, &refs).await?;
        let mut changes = vec![self.put_text(key.file(), &draft.markdown).await?];
        let folder = key.attachments_folder();
        changes.extend(
            self.to_upload_changes(key, &draft.markdown, &folder)
                .await?,
        );

        let title = parse_front_matter(&draft.markdown).title;
        let mut message = format!("Draft: {}\n\n", title.as_deref().unwrap_or("Untitled"));
        if let Some(blob) = &draft.base_blob {
            message.push_str(&format!("{BASE_BLOB}{blob}\n"));
        }
        if let Some(parent) = &draft.parent {
            message.push_str(&format!("{PARENT}{parent}\n"));
        }
        let commit = write_commit(self.git(), &base, &changes, &draft.author, &message).await?;
        let mut updates = vec![RefUpdate::Set {
            name: format!("{LOCAL}{name}"),
            commit: commit.sha,
        }];
        if let Some(discarded) = refs.discarded.get(&name) {
            updates.push(DraftRefs::delete_discarded(&name, discarded));
        }
        update_refs(self.git(), &updates).await?;
        self.0.drafts_changed.notify_one();
        Ok(())
    }

    /// The `main` commit the edit began from.
    async fn find_base(
        &self,
        key: &DraftKey,
        draft: &DraftCommit,
        refs: &DraftRefs,
    ) -> Result<String> {
        if let Some(commit) = refs.commit(&key.name()) {
            let (base, previous) = self.load_draft_commit(key, commit).await?;
            if previous.base_blob == draft.base_blob {
                return Ok(base);
            }
        }
        let head = self.index().head.clone();
        let DraftTarget::Page(path) = &key.target else {
            return Ok(head);
        };
        let Some(blob) = &draft.base_blob else {
            return Ok(head);
        };
        if self
            .index()
            .pages
            .get(path)
            .is_some_and(|page| page.blob == *blob)
        {
            return Ok(head);
        }
        let found = find_commit_with_blob(self.git(), &key.file(), blob).await?;
        Ok(found.unwrap_or(head))
    }

    fn is_saved_text(&self, key: &DraftKey, markdown: &str) -> bool {
        let DraftTarget::Page(path) = &key.target else {
            return false;
        };
        let index = self.index();
        let page = index.pages.get(path);
        page.is_some_and(|page| page.markdown.as_deref() == Some(markdown))
    }
}

/// Where a repository path leads after the page `from` became `to`.
pub(super) fn to_moved_file(file: &str, from: &PagePath, to: &PagePath) -> String {
    match is_within(file, from.as_str()) {
        true => format!("{to}{}", &file[from.as_str().len()..]),
        false => file.to_owned(),
    }
}

pub(super) fn check_sha(text: &str) -> ApiResult<()> {
    let valid = text.len() == 40 && text.bytes().all(|byte| byte.is_ascii_hexdigit());
    match valid {
        true => Ok(()),
        false => Err(ApiError::bad_request("Not a Git object name.")),
    }
}

use std::collections::{BTreeMap, BTreeSet, HashMap};

use anyhow::Result;

use super::{DraftKey, Wiki, drafts::DRAFTS};
use crate::git::{LeasedPush, RefUpdate, load_refs, load_remote_refs, push_leased, update_refs};

// Holds every commit this server may have put on a draft branch, written before
// the push because its reply can get lost.
const RECORDS: &str = "refs/pushed/drafts/";
const BRANCHES_PER_PUSH: usize = 20;

struct Change {
    name: String,
    draft: Option<String>,
    remote: Option<String>,
}

impl Wiki {
    pub async fn push_drafts(&self) -> Result<()> {
        let _pushing = self.0.pushing.lock().await;
        let git = self.git();
        let remote = load_remote_refs(git, DRAFTS).await?;
        let records = load_refs(git, RECORDS).await?;
        let mut recorded: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
        for (record, commit) in records {
            let name = record.trim_start_matches(RECORDS).rsplit_once('/');
            if let Some((name, _)) = name {
                recorded.entry(name.to_owned()).or_default().insert(commit);
            }
        }
        let drafts: HashMap<String, String> = self
            .find_drafts("")
            .await?
            .into_iter()
            .map(|(key, commit)| (key.name(), commit))
            .collect();

        let names: BTreeSet<&String> = drafts.keys().chain(recorded.keys()).collect();
        let mut settled = Vec::new();
        let mut changes = Vec::new();
        for name in names {
            let change = Change {
                name: name.clone(),
                draft: drafts.get(name).cloned(),
                remote: remote.get(&format!("{DRAFTS}{name}")).cloned(),
            };
            let is_ours = |commit| recorded.get(name).is_some_and(|ours| ours.contains(commit));
            if change.remote == change.draft {
                settled.push(change);
            } else if change.remote.as_ref().is_none_or(is_ours) {
                changes.push(change);
            } else if change.draft.is_none() {
                settled.push(change);
            } else {
                tracing::warn!("draft {name} stays local: another server wrote its branch");
            }
        }
        *self.0.pushed.write().expect("pushed lock") = settled
            .iter()
            .filter_map(|change| Some((change.name.clone(), change.draft.clone()?)))
            .collect();
        self.settle(&settled, &recorded).await?;

        for changes in changes.chunks(BRANCHES_PER_PUSH) {
            let intended: Vec<RefUpdate> = changes.iter().filter_map(to_record).collect();
            update_refs(git, &intended).await?;
            let pushes: Vec<LeasedPush> = changes
                .iter()
                .map(|change| LeasedPush {
                    name: format!("{DRAFTS}{}", change.name),
                    commit: change.draft.clone(),
                    expected: change.remote.clone(),
                })
                .collect();
            push_leased(git, &pushes).await?;
            self.settle(changes, &recorded).await?;
            let mut pushed = self.0.pushed.write().expect("pushed lock");
            for change in changes {
                if let Some(draft) = &change.draft {
                    pushed.insert(change.name.clone(), draft.clone());
                }
            }
        }
        Ok(())
    }

    pub(super) fn is_pushed(&self, key: &DraftKey, commit: &str) -> bool {
        let pushed = self.0.pushed.read().expect("pushed lock");
        pushed.get(&key.name()).is_some_and(|sha| sha == commit)
    }

    async fn settle(
        &self,
        changes: &[Change],
        recorded: &BTreeMap<String, BTreeSet<String>>,
    ) -> Result<()> {
        let mut updates = Vec::new();
        for change in changes {
            let old = recorded.get(&change.name).into_iter().flatten();
            for commit in old.filter(|commit| Some(*commit) != change.draft.as_ref()) {
                updates.push(RefUpdate::Delete {
                    name: format!("{RECORDS}{}/{commit}", change.name),
                    commit: commit.clone(),
                });
            }
            updates.extend(to_record(change));
        }
        update_refs(self.git(), &updates).await
    }
}

pub(super) fn record_pushed(name: &str, commit: &str) -> RefUpdate {
    RefUpdate::Set {
        name: format!("{RECORDS}{name}/{commit}"),
        commit: commit.to_owned(),
    }
}

fn to_record(change: &Change) -> Option<RefUpdate> {
    let draft = change.draft.as_ref()?;
    Some(record_pushed(&change.name, draft))
}

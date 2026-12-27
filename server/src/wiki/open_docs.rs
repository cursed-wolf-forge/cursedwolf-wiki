use std::{
    fs::{self, File},
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, bail};

use super::{DraftKey, drafts::DRAFTS, push_drafts::record_pushed, uploads::uploads_folder};
use crate::{
    config::Config,
    git::{
        Git, RefUpdate, clear_leftovers, clone_docs, configure_clone, load_config, load_files,
        load_refs, set_config, update_refs, write_object_to_file,
    },
    pages::FileName,
};

const FETCHED_DRAFTS: &str = "refs/remotes/origin/drafts/";
const MARK: &str = "wiki.draftsRestored";
const REMOTE: &str = "remote.origin.url";

pub async fn open_docs(config: &Config) -> Result<(Git, File)> {
    let dir = &config.docs_dir;
    let remote = config.docs_remote.as_deref();
    let parent = dir.parent().context("WIKI_DOCS_DIR has no parent folder")?;
    fs::create_dir_all(parent)?;
    let lock = File::create(beside(dir, "lock"))?;
    lock.try_lock()
        .context("another wiki server is using this clone")?;

    if !dir.join(".git").exists() {
        clone(dir, remote).await?;
    }
    let git = Git::new(dir.clone());
    if load_config(&git, MARK).await?.as_deref() != Some("true") {
        bail!(
            "{} is a Git repository this server did not clone. Point WIKI_DOCS_DIR at a folder that does not exist yet",
            dir.display()
        );
    }
    if remote.is_some() && load_config(&git, REMOTE).await?.as_deref() != remote {
        bail!(
            "{} is a clone of another remote than WIKI_DOCS_REMOTE. Point WIKI_DOCS_DIR at a folder that does not exist yet",
            dir.display()
        );
    }
    clear_leftovers(&git).await?;
    configure_clone(&git).await?;
    Ok((git, lock))
}

async fn clone(dir: &Path, remote: Option<&str>) -> Result<()> {
    if dir.exists() {
        fs::remove_dir(dir)
            .with_context(|| format!("{} exists and is not a clone", dir.display()))?;
    }
    let remote = remote.with_context(|| {
        format!(
            "{} does not exist, so WIKI_DOCS_REMOTE must say what to clone",
            dir.display()
        )
    })?;
    let unfinished = beside(dir, "cloning");
    if unfinished.exists() {
        fs::remove_dir_all(&unfinished)?;
    }
    let git = clone_docs(&unfinished, remote).await?;
    restore_drafts(&git).await?;
    set_config(&git, MARK, "true").await?;
    fs::rename(&unfinished, dir)?;
    Ok(())
}

async fn restore_drafts(git: &Git) -> Result<()> {
    let main = load_files(git, "refs/remotes/origin/main", "").await?;
    let mut updates = Vec::new();
    for (name, commit) in load_refs(git, FETCHED_DRAFTS).await? {
        let name = name.trim_start_matches(FETCHED_DRAFTS);
        let Some(key) = DraftKey::from_name(name) else {
            continue;
        };
        let branch_folder = key.attachments_folder();
        let folder = uploads_folder(git, &key);
        fs::create_dir_all(&folder)?;
        for (path, file) in load_files(git, &commit, &branch_folder).await? {
            let upload = path
                .strip_prefix(&format!("{branch_folder}/"))
                .and_then(FileName::parse);
            if let Some(upload) = upload
                && main.get(&path) != Some(&file)
            {
                write_object_to_file(git, &file.blob, &folder.join(upload.as_str())).await?;
            }
        }
        updates.push(record_pushed(name, &commit));
        updates.push(RefUpdate::Set {
            name: format!("{DRAFTS}{name}"),
            commit,
        });
    }
    update_refs(git, &updates).await
}

fn beside(dir: &Path, extension: &str) -> PathBuf {
    let mut name = dir.as_os_str().to_owned();
    name.push(".");
    name.push(extension);
    name.into()
}

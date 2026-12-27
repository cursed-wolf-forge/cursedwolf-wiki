use std::{path::Path, time::Duration};

use anyhow::{Context, Result, bail};
use tokio::fs;

use super::{Git, checkout_main, load_config};

const MARK: &str = "wiki.clone";

/// Opens the server's clone, making it first when `dir` is missing. A folder
/// this server did not clone is refused, because saving resets the clone.
pub async fn open_clone(dir: &Path, remote: Option<&str>) -> Result<Git> {
    if fs::try_exists(dir.join(".git")).await? {
        let git = Git::new(dir.to_owned());
        if load_config(&git, MARK).await?.as_deref() != Some("true") {
            bail!(
                "{} is a Git repository this server did not clone. Point WIKI_DOCS_DIR at a folder that does not exist yet",
                dir.display()
            );
        }
        configure(&git).await?;
        if let Some(remote) = remote {
            set_config(&git, "remote.origin.url", remote).await?;
        }
        return Ok(git);
    }
    if fs::try_exists(dir).await? {
        // Only succeeds on an empty folder, such as a new volume.
        fs::remove_dir(dir)
            .await
            .with_context(|| format!("{} exists and is not a clone", dir.display()))?;
    }
    let remote = remote.with_context(|| {
        format!(
            "{} does not exist, so WIKI_DOCS_REMOTE must say what to clone",
            dir.display()
        )
    })?;
    clone(dir, remote).await
}

async fn clone(dir: &Path, remote: &str) -> Result<Git> {
    let parent = dir.parent().context("WIKI_DOCS_DIR has no parent folder")?;
    fs::create_dir_all(parent).await?;
    // Cloned aside and renamed, so an interrupted clone is never mistaken for a whole one.
    let partial = tempfile::Builder::new()
        .prefix(".wiki-clone-")
        .tempdir_in(parent)?;
    let target = partial.path().join("clone");
    tracing::info!("cloning the docs repository");
    Git::bare_call([
        "clone",
        "--quiet",
        "--no-checkout",
        "--no-tags",
        "--branch=main",
        "--",
    ])
    .arg(remote)
    .arg(&target)
    .timeout(Duration::from_secs(900))
    .bytes()
    .await?;
    let git = Git::new(target.clone());
    configure(&git).await?;
    checkout_main(&git, "refs/remotes/origin/main").await?;
    set_config(&git, MARK, "true").await?;
    fs::rename(&target, dir).await?;
    Ok(Git::new(dir.to_owned()))
}

async fn configure(git: &Git) -> Result<()> {
    fs::create_dir_all(git.state_dir()).await?;
    let settings = [
        // Files stay byte for byte what Git holds.
        ("core.autocrlf", "false"),
        ("core.eol", "lf"),
        // A symbolic link in the repository must not lead out of it.
        ("core.symlinks", "false"),
        ("core.longpaths", "true"),
        ("core.hooksPath", ".git/wiki/no-hooks"),
        ("core.fsmonitor", "false"),
        // Attachments stream instead of being held in memory.
        ("core.bigFileThreshold", "2m"),
        ("core.packedRefsTimeout", "10000"),
        ("core.filesRefLockTimeout", "5000"),
        ("gc.auto", "0"),
        ("maintenance.auto", "false"),
        ("pack.threads", "1"),
        ("pack.windowMemory", "16m"),
        ("push.followTags", "false"),
    ];
    for (key, value) in settings {
        set_config(git, key, value).await?;
    }
    let info = git.work_tree().join(".git").join("info");
    fs::create_dir_all(&info).await?;
    fs::write(info.join("attributes"), "* -text -ident !filter !eol\n").await?;
    Ok(())
}

async fn set_config(git: &Git, key: &str, value: &str) -> Result<()> {
    git.call(["config", "--local", "--replace-all", key, value])
        .bytes()
        .await?;
    Ok(())
}

use std::fs;

use anyhow::Result;

use super::{Git, set_config};

pub async fn configure_clone(git: &Git) -> Result<()> {
    let settings = [
        ("core.autocrlf", "false"),
        ("core.eol", "lf"),
        // A symbolic link in the repository could lead out of it.
        ("core.symlinks", "false"),
        ("core.longpaths", "true"),
        ("core.hooksPath", ".git/wiki/no-hooks"),
        ("core.fsmonitor", "false"),
        // By default a host crash can leave new objects and refs empty.
        ("core.fsync", "added,reference"),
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
    fs::create_dir_all(&info)?;
    fs::write(info.join("attributes"), "* -text -ident !filter !eol\n")?;
    Ok(())
}

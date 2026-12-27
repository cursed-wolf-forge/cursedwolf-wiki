use std::{path::Path, time::Duration};

use anyhow::Result;

use super::{Git, checkout_main, configure_clone};

pub async fn clone_docs(target: &Path, remote: &str) -> Result<Git> {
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
    .arg(target)
    .timeout(Duration::from_secs(900))
    .bytes()
    .await?;
    let git = Git::new(target.to_owned());
    configure_clone(&git).await?;
    checkout_main(&git, "refs/remotes/origin/main").await?;
    Ok(git)
}

use anyhow::Result;

use super::Git;

/// Makes `main` and the working tree equal `commit`.
pub async fn checkout_main(git: &Git, commit: &str) -> Result<()> {
    git.call(["reset", "--hard", "--quiet", commit])
        .bytes()
        .await?;
    Ok(())
}

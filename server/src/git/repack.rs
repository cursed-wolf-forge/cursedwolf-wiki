use anyhow::Result;

use super::Git;

/// Packs loose objects without rewriting the large existing packs.
pub async fn repack(git: &Git) -> Result<()> {
    git.call(["repack", "-d", "--quiet", "--geometric=2"])
        .bytes()
        .await?;
    Ok(())
}

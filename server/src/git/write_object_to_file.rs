use std::path::Path;

use anyhow::Result;

use super::Git;

pub async fn write_object_to_file(git: &Git, blob: &str, file: &Path) -> Result<()> {
    let output = std::fs::File::create(file)?;
    git.call(["cat-file", "blob", blob])
        .stdout_to(output)
        .bytes()
        .await?;
    Ok(())
}

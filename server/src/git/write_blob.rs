use std::path::Path;

use anyhow::Result;

use super::Git;

/// Stores text as a blob, unchanged.
pub async fn write_blob(git: &Git, text: &str) -> Result<String> {
    git.call(["hash-object", "-w", "--no-filters", "--stdin"])
        .stdin(text)
        .text()
        .await
}

/// Stores a file as a blob, unchanged.
pub async fn write_file_blob(git: &Git, file: &Path) -> Result<String> {
    git.call(["hash-object", "-w", "--no-filters", "--"])
        .arg(file)
        .text()
        .await
}

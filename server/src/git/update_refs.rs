use anyhow::Result;

use super::Git;

#[derive(Debug, Clone)]
pub enum RefUpdate {
    Set { name: String, commit: String },
    Delete { name: String, commit: String },
}

pub async fn update_refs(git: &Git, updates: &[RefUpdate]) -> Result<()> {
    if updates.is_empty() {
        return Ok(());
    }
    let script: String = updates
        .iter()
        .map(|update| match update {
            RefUpdate::Set { name, commit } => format!("update {name} {commit}\n"),
            RefUpdate::Delete { name, commit } => format!("delete {name} {commit}\n"),
        })
        .collect();
    git.call(["update-ref", "--stdin"])
        .stdin(script)
        .bytes()
        .await?;
    Ok(())
}

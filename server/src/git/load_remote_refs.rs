use std::{collections::BTreeMap, time::Duration};

use anyhow::Result;

use super::Git;

pub async fn load_remote_refs(git: &Git, folder: &str) -> Result<BTreeMap<String, String>> {
    let pattern = format!("{folder}*");
    let listing = git
        .call(["ls-remote", "--refs", "origin", &pattern])
        .timeout(Duration::from_secs(30))
        .text()
        .await?;
    let refs = listing
        .lines()
        .filter_map(|line| line.split_once('\t'))
        // The pattern also matches the end of a longer name.
        .filter(|(_, name)| name.starts_with(folder))
        .map(|(sha, name)| (name.to_owned(), sha.to_owned()))
        .collect();
    Ok(refs)
}

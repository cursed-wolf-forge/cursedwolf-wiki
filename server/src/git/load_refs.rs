use std::collections::BTreeMap;

use anyhow::Result;

use super::Git;

pub async fn load_refs(git: &Git, folder: &str) -> Result<BTreeMap<String, String>> {
    let format = "--format=%(objectname) %(refname)";
    let listing = git.call(["for-each-ref", format, folder]).text().await?;
    let refs = listing
        .lines()
        .filter_map(|line| line.split_once(' '))
        .map(|(sha, name)| (name.to_owned(), sha.to_owned()))
        .collect();
    Ok(refs)
}

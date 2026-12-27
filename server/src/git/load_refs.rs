use std::collections::BTreeMap;

use anyhow::Result;

use super::Git;

/// Refs matching any of the patterns (a full name or a leading folder), with
/// the commit each points at.
pub async fn load_refs(git: &Git, patterns: &[String]) -> Result<BTreeMap<String, String>> {
    let mut args = vec!["for-each-ref", "--format=%(objectname) %(refname)"];
    args.extend(patterns.iter().map(String::as_str));
    let listing = git.call(args).text().await?;
    let refs = listing
        .lines()
        .filter_map(|line| line.split_once(' '))
        .map(|(sha, name)| (name.to_owned(), sha.to_owned()))
        .collect();
    Ok(refs)
}

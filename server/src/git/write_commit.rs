use anyhow::Result;

use super::Git;

#[derive(Debug, Clone)]
pub enum Change {
    Put {
        path: String,
        mode: String,
        blob: String,
    },
    Remove {
        path: String,
    },
}

#[derive(Debug, Clone)]
pub struct Signature {
    pub name: String,
    pub email: String,
    pub at: jiff::Timestamp,
}

#[derive(Debug)]
pub struct Commit {
    pub sha: String,
    pub changed: bool,
}

/// Writes a commit on top of `parent` without touching any branch or the
/// working tree.
pub async fn write_commit(
    git: &Git,
    parent: &str,
    changes: &[Change],
    author: &Signature,
    message: &str,
) -> Result<Commit> {
    let folder = tempfile::tempdir_in(git.state_dir().join("tmp"))?;
    let index = folder.path().join("index");
    let in_index = |args: &[&str]| git.call(args).env("GIT_INDEX_FILE", &index);

    in_index(&["read-tree", parent]).bytes().await?;
    in_index(&["update-index", "-z", "--index-info"])
        .stdin(to_index_info(changes))
        .bytes()
        .await?;
    let tree = in_index(&["write-tree"]).text().await?;
    let parent_tree = git
        .call(["rev-parse", &format!("{parent}^{{tree}}")])
        .text()
        .await?;

    let date = format!("@{} +0000", author.at.as_second());
    let sha = git
        .call(["commit-tree", &tree, "-p", parent, "-F", "-"])
        .env("GIT_AUTHOR_NAME", &author.name)
        .env("GIT_AUTHOR_EMAIL", &author.email)
        .env("GIT_AUTHOR_DATE", &date)
        .env("GIT_COMMITTER_NAME", "Cursedwolf Wiki")
        .env("GIT_COMMITTER_EMAIL", "wiki@localhost")
        .env("GIT_COMMITTER_DATE", &date)
        .stdin(message)
        .text()
        .await?;
    Ok(Commit {
        sha,
        changed: tree != parent_tree,
    })
}

fn to_index_info(changes: &[Change]) -> String {
    let removals = changes.iter().filter_map(|change| match change {
        Change::Remove { path } => Some(format!("0 {}\t{path}\0", "0".repeat(40))),
        Change::Put { .. } => None,
    });
    let additions = changes.iter().filter_map(|change| match change {
        Change::Put { path, mode, blob } => Some(format!("{mode} {blob}\t{path}\0")),
        Change::Remove { .. } => None,
    });
    removals.chain(additions).collect()
}

use anyhow::{Context, Result};

use super::Git;
use crate::pages::PagePath;

#[derive(Debug)]
pub struct LogCommit {
    pub sha: String,
    pub at: i64,
    pub by: String,
    pub message: String,
    pub changes: Vec<LogChange>,
}

#[derive(Debug)]
pub struct LogChange {
    pub path: String,
    /// The former path of a renamed file.
    pub renamed_from: Option<String>,
    /// The rename left the content as it was.
    pub same_content: bool,
    pub deleted: bool,
}

/// Marks a commit that moved a folder, as `/<old> /<new>`. Git recognises a
/// moved file by its content, which fails for a short page whose links changed.
pub const MOVED: &str = "Wiki-Moved";

/// Commits that touched any `README.md`, newest first.
pub async fn load_log(git: &Git, range: &str) -> Result<Vec<LogCommit>> {
    let format =
        format!("--format=%x01%H%x1f%at%x1f%an%x1f%(trailers:key={MOVED},valueonly)%x1f%s");
    let output = git
        .call([
            "log",
            "-z",
            "--name-status",
            "--find-renames=60%",
            "-l0",
            &format,
            range,
            "--",
            "*README.md",
        ])
        .bytes()
        .await?;
    let output = String::from_utf8_lossy(&output);
    let mut tokens = output
        .split('\0')
        .map(|token| token.trim_start_matches('\n'))
        .filter(|token| !token.is_empty());
    let mut commits: Vec<LogCommit> = Vec::new();
    let mut moved: Moved = None;
    while let Some(token) = tokens.next() {
        if let Some(header) = token.strip_prefix('\x01') {
            let (commit, folders) = parse_header(header)?;
            commits.push(commit);
            moved = folders;
            continue;
        }
        let commit = commits.last_mut().context("git log started mid-commit")?;
        let first = tokens.next().context("git log status without a path")?;
        let renamed = token.starts_with('R');
        let path = match renamed {
            true => tokens.next().context("git log rename without a target")?,
            false => first,
        };
        let recorded = moved.as_ref().and_then(|(old, new)| {
            let page = PagePath::of_file(path)?;
            Some(page.moved(new, old)?.file())
        });
        commit.changes.push(LogChange {
            path: path.to_owned(),
            renamed_from: recorded.or_else(|| renamed.then(|| first.to_owned())),
            same_content: token == "R100",
            deleted: token == "D",
        });
    }
    Ok(commits)
}

type Moved = Option<(PagePath, PagePath)>;

fn parse_header(header: &str) -> Result<(LogCommit, Moved)> {
    let mut fields = header.splitn(5, '\x1f');
    let mut next = || fields.next().context("short git log header");
    let sha = next()?.to_owned();
    let at = next()?.parse()?;
    let by = next()?.to_owned();
    let moved = next()?.trim().split_once(' ').and_then(|(old, new)| {
        let parse = |path: &str| PagePath::parse(path.strip_prefix('/')?);
        Some((parse(old)?, parse(new)?))
    });
    let commit = LogCommit {
        sha,
        at,
        by,
        message: next()?.to_owned(),
        changes: Vec::new(),
    };
    Ok((commit, moved))
}

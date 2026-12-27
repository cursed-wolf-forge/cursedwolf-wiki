use std::time::Duration;

use anyhow::Result;

use super::{Git, command::stderr_of};

#[derive(Debug)]
pub enum Push {
    Done,
    /// Someone else pushed first.
    Behind,
    Failed(String),
}

/// Pushes `commit` to `main`, never by force.
pub async fn push_main(git: &Git, commit: &str) -> Result<Push> {
    let refspec = format!("{commit}:refs/heads/main");
    let output = git
        .call(["push", "--porcelain", "origin", &refspec])
        .timeout(Duration::from_secs(45))
        .output()
        .await?;
    if output.status.success() {
        return Ok(Push::Done);
    }
    let report = String::from_utf8_lossy(&output.stdout);
    let lost_race = [
        "[rejected]",
        "cannot lock ref",
        "incorrect old value",
        "failed to update ref",
    ];
    if lost_race.iter().any(|reason| report.contains(reason)) {
        return Ok(Push::Behind);
    }
    let reason = report.lines().find(|line| line.starts_with('!'));
    let reason = reason.unwrap_or_default().replace('\t', " ");
    Ok(Push::Failed(format!("{reason} {}", stderr_of(&output))))
}

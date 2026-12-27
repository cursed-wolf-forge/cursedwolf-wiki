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
    let lost_race = ["[rejected]", "cannot lock ref", "incorrect old value"];
    if lost_race.iter().any(|reason| report.contains(reason)) {
        return Ok(Push::Behind);
    }
    Ok(Push::Failed(format!(
        "{} {}",
        report.trim(),
        stderr_of(&output)
    )))
}

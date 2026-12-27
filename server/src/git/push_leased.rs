use std::time::Duration;

use anyhow::Result;

use super::Git;

#[derive(Debug, Clone)]
pub struct LeasedPush {
    pub name: String,
    pub commit: Option<String>,
    pub expected: Option<String>,
}

pub async fn push_leased(git: &Git, pushes: &[LeasedPush]) -> Result<()> {
    let mut args = vec!["push".to_owned(), "--quiet".to_owned()];
    // An empty expectation means the branch must not exist yet.
    args.extend(pushes.iter().map(|push| {
        let expected = push.expected.as_deref().unwrap_or_default();
        format!("--force-with-lease={}:{expected}", push.name)
    }));
    args.push("origin".to_owned());
    args.extend(pushes.iter().map(|push| {
        let commit = push.commit.as_deref().unwrap_or_default();
        format!("{commit}:{}", push.name)
    }));
    git.call(args)
        .timeout(Duration::from_secs(120))
        .bytes()
        .await?;
    Ok(())
}

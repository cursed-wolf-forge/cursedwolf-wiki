use anyhow::{Context, Result};

use super::Git;

/// Reads objects by name (`<sha>` or `<commit>:<path>`) in one process. A name
/// that does not exist gives `None`.
pub async fn load_objects(git: &Git, names: &[String]) -> Result<Vec<Option<Vec<u8>>>> {
    if names.is_empty() {
        return Ok(Vec::new());
    }
    let mut input = names.join("\n");
    input.push('\n');
    let output = git
        .call(["cat-file", "--batch"])
        .stdin(input)
        .bytes()
        .await?;
    let mut rest = output.as_slice();
    let mut objects = Vec::with_capacity(names.len());
    for _ in names {
        let line_end = rest
            .iter()
            .position(|byte| *byte == b'\n')
            .context("git cat-file ended early")?;
        let header = std::str::from_utf8(&rest[..line_end])?;
        rest = &rest[line_end + 1..];
        if header.ends_with(" missing") {
            objects.push(None);
            continue;
        }
        let size: usize = header
            .rsplit(' ')
            .next()
            .context("empty git cat-file header")?
            .parse()
            .with_context(|| format!("unexpected git cat-file header {header:?}"))?;
        let content = rest.get(..size).context("git cat-file ended early")?;
        objects.push(Some(content.to_vec()));
        rest = rest.get(size + 1..).context("git cat-file ended early")?;
    }
    Ok(objects)
}

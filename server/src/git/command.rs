use std::{
    ffi::OsStr,
    path::{Path, PathBuf},
    process::{Output, Stdio},
    time::Duration,
};

use anyhow::{Context, Result, bail};
use tokio::{io::AsyncWriteExt, process::Command};

const LOCAL_TIMEOUT: Duration = Duration::from_secs(120);

/// The server's clone, and the only way this program starts Git.
#[derive(Debug, Clone)]
pub struct Git {
    work_tree: PathBuf,
}

impl Git {
    pub fn new(work_tree: PathBuf) -> Self {
        Self { work_tree }
    }

    pub fn work_tree(&self) -> &Path {
        &self.work_tree
    }

    /// Server state that must live beside the clone but outside its tree.
    pub fn state_dir(&self) -> PathBuf {
        self.work_tree.join(".git").join("wiki")
    }

    pub fn call<I, S>(&self, args: I) -> GitCall
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let mut command = base_command();
        command
            .current_dir(&self.work_tree)
            .env("GIT_DIR", self.work_tree.join(".git"))
            .env("GIT_WORK_TREE", &self.work_tree)
            .args(args);
        GitCall::new(command)
    }

    /// Git without a repository, for cloning.
    pub fn bare_call<I, S>(args: I) -> GitCall
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let mut command = base_command();
        command.args(args);
        GitCall::new(command)
    }
}

pub struct GitCall {
    command: Command,
    stdin: Option<Vec<u8>>,
    timeout: Duration,
}

impl GitCall {
    fn new(command: Command) -> Self {
        Self {
            command,
            stdin: None,
            timeout: LOCAL_TIMEOUT,
        }
    }

    pub fn stdin(mut self, input: impl Into<Vec<u8>>) -> Self {
        self.stdin = Some(input.into());
        self
    }

    pub fn env(mut self, key: &str, value: impl AsRef<OsStr>) -> Self {
        self.command.env(key, value);
        self
    }

    pub fn timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    pub fn arg(mut self, arg: impl AsRef<OsStr>) -> Self {
        self.command.arg(arg);
        self
    }

    pub fn args(mut self, args: impl IntoIterator<Item = String>) -> Self {
        self.command.args(args);
        self
    }

    /// Adds arguments naming files in `folder`.
    pub fn args_in<const N: usize>(mut self, folder: &Path, names: [&str; N]) -> Self {
        self.command
            .args(names.map(|name| folder.join(name).into_os_string()));
        self
    }

    pub fn stdout_to(mut self, file: std::fs::File) -> Self {
        self.command.stdout(file);
        self
    }

    /// Runs to the end whatever the exit code.
    pub async fn output(mut self) -> Result<Output> {
        let name = self.name();
        self.command.stdin(match self.stdin {
            Some(_) => Stdio::piped(),
            None => Stdio::null(),
        });
        let mut child = self
            .command
            .spawn()
            .context("could not start git; is it installed?")?;
        let input = child.stdin.take().zip(self.stdin);
        let feed = async move {
            if let Some((mut pipe, bytes)) = input {
                // Git may exit before reading everything; its exit code tells why.
                let _ = pipe.write_all(&bytes).await;
            }
        };
        let run = async { tokio::join!(feed, child.wait_with_output()).1 };
        tokio::time::timeout(self.timeout, run)
            .await
            .with_context(|| format!("git {name} took too long"))?
            .with_context(|| format!("git {name} could not be run"))
    }

    /// Runs and fails on a non-zero exit code.
    pub async fn bytes(self) -> Result<Vec<u8>> {
        let name = self.name();
        let output = self.output().await?;
        if !output.status.success() {
            bail!("git {name} failed: {}", stderr_of(&output));
        }
        Ok(output.stdout)
    }

    pub async fn text(self) -> Result<String> {
        let bytes = self.bytes().await?;
        Ok(String::from_utf8(bytes)?.trim_end().to_owned())
    }

    fn name(&self) -> String {
        let mut args = self.command.as_std().get_args();
        args.next()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    }
}

/// Git's own explanation on one line, without credentials from any URL in it.
pub fn stderr_of(output: &Output) -> String {
    let text = String::from_utf8_lossy(&output.stderr);
    let words: Vec<String> = text.split_whitespace().map(without_credentials).collect();
    words.join(" ")
}

fn without_credentials(word: &str) -> String {
    let Some(start) = word.find("://").map(|at| at + 3) else {
        return word.to_owned();
    };
    let authority_end = word[start..].find('/').map_or(word.len(), |at| start + at);
    match word[start..authority_end].rfind('@') {
        Some(at) => format!("{}{}", &word[..start], &word[start + at + 1..]),
        None => word.to_owned(),
    }
}

fn base_command() -> Command {
    let mut command = Command::new("git");
    for inherited in [
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_INDEX_FILE",
        "GIT_OBJECT_DIRECTORY",
        "GIT_ALTERNATE_OBJECT_DIRECTORIES",
        "GIT_NAMESPACE",
    ] {
        command.env_remove(inherited);
    }
    if std::env::var_os("GIT_SSH_COMMAND").is_none() {
        command.env("GIT_SSH_COMMAND", "ssh -o BatchMode=yes");
    }
    command
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never")
        .env("LC_ALL", "C")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    command
}

#[cfg(test)]
mod tests {
    use super::without_credentials;

    #[test]
    fn credentials_are_removed_from_urls() {
        assert_eq!(
            without_credentials("'https://user:secret@github.com/a/b.git/'"),
            "'https://github.com/a/b.git/'"
        );
        assert_eq!(
            without_credentials("https://github.com/a@b"),
            "https://github.com/a@b"
        );
    }
}

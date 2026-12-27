use std::{net::SocketAddr, path::PathBuf, str::FromStr};

use anyhow::{Context, Result, bail, ensure};

#[derive(Debug, Clone)]
pub struct Config {
    pub docs_dir: PathBuf,
    pub docs_remote: Option<String>,
    pub bind: Bind,
    pub identity: IdentitySource,
}

#[derive(Debug, Clone)]
pub enum Bind {
    Tcp(SocketAddr),
    #[cfg(unix)]
    Socket(PathBuf),
}

impl FromStr for Bind {
    type Err = anyhow::Error;

    fn from_str(text: &str) -> Result<Self> {
        #[cfg(unix)]
        if let Some(path) = text.strip_prefix("unix:") {
            return Ok(Self::Socket(path.into()));
        }
        let address: SocketAddr = text
            .parse()
            .context("WIKI_BIND must be an address and port, such as 127.0.0.1:8080")?;
        ensure!(
            address.ip().is_loopback(),
            "WIKI_BIND must be a loopback address"
        );
        Ok(Self::Tcp(address))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IdentitySource {
    Local,
    Tailscale,
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let docs_dir = read("WIKI_DOCS_DIR")?.unwrap_or_else(|| "../cursedwolf-docs-clone".into());
        let bind = read("WIKI_BIND")?
            .unwrap_or_else(|| "127.0.0.1:8080".into())
            .parse()?;
        let identity = match read("WIKI_IDENTITY")?.as_deref() {
            None | Some("local") => IdentitySource::Local,
            Some("tailscale") => IdentitySource::Tailscale,
            Some(other) => bail!("WIKI_IDENTITY must be local or tailscale, not {other:?}"),
        };
        Ok(Self {
            docs_dir: std::path::absolute(docs_dir)?,
            docs_remote: read("WIKI_DOCS_REMOTE")?,
            bind,
            identity,
        })
    }
}

fn read(name: &str) -> Result<Option<String>> {
    match std::env::var(name) {
        Ok(value) => Ok(Some(value).filter(|value| !value.is_empty())),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(error) => Err(error).with_context(|| format!("could not read {name}")),
    }
}

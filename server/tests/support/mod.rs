use std::{fs::File, path::Path, process::Command};

use axum::{
    Router,
    body::Body,
    http::{HeaderMap, Method, Request, StatusCode},
};
use http_body_util::BodyExt;
use serde_json::Value;
use server::{
    build_app,
    config::{Config, IdentitySource},
    wiki::Wiki,
};
use tempfile::TempDir;
use tower::ServiceExt;

pub struct TestWiki {
    pub folder: TempDir,
    pub wiki: Wiki,
    app: Router,
}

pub struct Reply {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub bytes: Vec<u8>,
}

impl Reply {
    #[track_caller]
    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.bytes)
            .unwrap_or_else(|_| panic!("not JSON: {}", String::from_utf8_lossy(&self.bytes)))
    }

    #[track_caller]
    pub fn ok(&self) -> Value {
        assert_eq!(
            self.status,
            StatusCode::OK,
            "{}",
            String::from_utf8_lossy(&self.bytes)
        );
        self.json()
    }

    #[track_caller]
    pub fn error(&self, status: u16, code: &str) -> Value {
        let body = self.json();
        assert_eq!(self.status.as_u16(), status, "{body}");
        assert_eq!(body["defined"], true);
        assert_eq!(body["code"], code);
        assert_eq!(body["status"], status);
        assert!(body["message"].is_string());
        let allowed = ["defined", "code", "status", "message", "data"];
        for key in body.as_object().unwrap().keys() {
            assert!(allowed.contains(&key.as_str()), "extra key {key}");
        }
        body
    }
}

impl TestWiki {
    pub async fn start(files: &[(&str, &str)]) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let remote = remote_of(folder.path());
        git(
            folder.path(),
            &["init", "-q", "--bare", "-b", "main", "remote.git"],
        );
        git(folder.path(), &["clone", "-q", &remote, "outside"]);
        let outside = folder.path().join("outside");
        git(&outside, &["config", "core.autocrlf", "false"]);
        git(&outside, &["config", "core.longpaths", "true"]);
        let bare = folder.path().join("remote.git");
        git(&bare, &["config", "core.longpaths", "true"]);
        git(&outside, &["symbolic-ref", "HEAD", "refs/heads/main"]);
        write_files(&outside, files);
        git(&outside, &["add", "-A"]);
        commit_as_robin(&outside, "Seed");
        git(&outside, &["push", "-q", "origin", "main"]);
        Self::open(folder, IdentitySource::Tailscale).await
    }

    pub async fn open(folder: TempDir, identity: IdentitySource) -> Self {
        let remote = remote_of(folder.path());
        Self::open_on(folder, remote, identity).await
    }

    pub async fn open_beside(&self) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let remote = remote_of(self.folder.path());
        Self::open_on(folder, remote, IdentitySource::Tailscale).await
    }

    async fn open_on(folder: TempDir, remote: String, identity: IdentitySource) -> Self {
        let config = Config {
            docs_dir: folder.path().join("clone"),
            docs_remote: Some(remote),
            bind: "127.0.0.1:0".parse().unwrap(),
            identity,
        };
        let wiki = Wiki::open(&config).await.unwrap();
        Self {
            app: build_app(wiki.clone()),
            folder,
            wiki,
        }
    }

    pub fn stop(self) -> TempDir {
        let Self { app, folder, wiki } = self;
        drop((app, wiki));
        // A git process another test is starting can hold a copy of the lock for a moment. Unlocking
        // releases every copy, closing the file does not.
        let lock = File::open(folder.path().join("clone.lock")).unwrap();
        lock.lock().unwrap();
        lock.unlock().unwrap();
        folder
    }

    pub async fn send(&self, request: Request<Body>) -> Reply {
        let response = self.app.clone().oneshot(request).await.unwrap();
        let (parts, body) = response.into_parts();
        Reply {
            status: parts.status,
            headers: parts.headers,
            bytes: body.collect().await.unwrap().to_bytes().to_vec(),
        }
    }

    pub async fn get(&self, person: &str, uri: &str) -> Reply {
        self.send(
            request(Method::GET, person, uri)
                .body(Body::empty())
                .unwrap(),
        )
        .await
    }

    pub async fn write(&self, method: Method, person: &str, uri: &str, body: Value) -> Reply {
        let request = request(method, person, uri)
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .unwrap();
        self.send(request).await
    }

    pub async fn upload(&self, person: &str, uri: &str, bytes: &[u8]) -> Reply {
        let request = request(Method::POST, person, uri)
            .body(Body::from(bytes.to_vec()))
            .unwrap();
        self.send(request).await
    }

    pub async fn blob(&self, path: &str) -> String {
        let page = self
            .get("kit", &format!("/api/page?path={path}"))
            .await
            .ok();
        page["blob"].as_str().unwrap().to_owned()
    }

    pub fn remote(&self, args: &[&str]) -> String {
        git(&self.folder.path().join("remote.git"), args)
    }

    pub fn clone_git(&self, args: &[&str]) -> String {
        git(&self.folder.path().join("clone"), args)
    }

    pub fn outside_git(&self, args: &[&str]) -> String {
        let identity = [
            "-c",
            "user.name=Robin",
            "-c",
            "user.email=robin@example.com",
        ];
        git(
            &self.folder.path().join("outside"),
            &[identity.as_slice(), args].concat(),
        )
    }

    pub fn remote_file(&self, revision: &str, path: &str) -> String {
        let bytes = git_bytes(
            &self.folder.path().join("remote.git"),
            &["show", &format!("{revision}:{path}")],
        );
        String::from_utf8(bytes).unwrap()
    }

    pub fn commit_outside(&self, files: &[(&str, impl AsRef<[u8]>)]) {
        let outside = self.folder.path().join("outside");
        git(&outside, &["pull", "-q", "--ff-only", "origin", "main"]);
        write_files(&outside, files);
        for (path, _) in files {
            git(&outside, &["add", "--", path]);
        }
        commit_as_robin(&outside, "Edit on GitHub");
        git(&outside, &["push", "-q", "origin", "main"]);
    }

    pub fn set_pre_receive_hook(&self, script: &str) {
        let hooks = self.folder.path().join("remote.git").join("hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = hooks.join("pre-receive");
        std::fs::write(&hook, format!("#!/bin/sh\n{script}\n")).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
    }
}

pub fn request(method: Method, person: &str, uri: &str) -> axum::http::request::Builder {
    Request::builder()
        .method(method)
        .uri(uri)
        .header("host", "wiki.example.ts.net")
        .header("x-wiki", "1")
        .header("tailscale-user-login", format!("{person}@example.com"))
        .header("tailscale-user-name", person)
}

pub fn page(title: &str, body: &str) -> String {
    format!("---\ntitle: {title}\n---\n\n{body}\n")
}

fn remote_of(folder: &Path) -> String {
    folder.join("remote.git").to_str().unwrap().to_owned()
}

fn write_files(folder: &Path, files: &[(&str, impl AsRef<[u8]>)]) {
    for (path, content) in files {
        let file = folder.join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, content).unwrap();
    }
}

fn commit_as_robin(folder: &Path, message: &str) {
    let identity = [
        "-c",
        "user.name=Robin",
        "-c",
        "user.email=robin@example.com",
    ];
    let commit = ["commit", "-q", "--no-gpg-sign", "-m", message];
    git(folder, &[identity.as_slice(), commit.as_slice()].concat());
}

fn git(folder: &Path, args: &[&str]) -> String {
    let text = String::from_utf8(git_bytes(folder, args)).unwrap();
    text.trim_end().to_owned()
}

fn git_bytes(folder: &Path, args: &[&str]) -> Vec<u8> {
    let output = Command::new("git")
        .current_dir(folder)
        .args(args)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "git {args:?}: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    output.stdout
}

mod support;

use std::path::Path;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode},
};
use serde_json::json;
use server::{
    config::{Config, IdentitySource},
    wiki::Wiki,
};
use support::{TestWiki, page, request};

#[tokio::test]
async fn save_pushes_one_commit_by_the_person() {
    let test = TestWiki::start(&[("README.md", &page("Home", "old"))]).await;
    let blob = test.blob("").await;
    let text = page("Home", "new");
    let body = json!({ "markdown": text, "baseBlob": blob });
    let reply = test
        .write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();

    assert_eq!(reply["merged"], false);
    assert_eq!(reply["page"]["markdown"], text);
    assert_eq!(reply["page"]["updatedBy"], "kit");
    assert_eq!(test.remote_file("main", "README.md"), text);
    assert_eq!(
        test.remote(&["log", "--format=%an <%ae> %cn: %s", "main"]),
        "kit <kit@example.com> Cursed Wolf Wiki: Update Home\n\
         Robin <robin@example.com> Robin: Seed"
    );
    assert_eq!(test.clone_git(&["status", "--porcelain"]), "");
    assert_eq!(
        test.clone_git(&["rev-parse", "main"]),
        test.remote(&["rev-parse", "main"])
    );
}

#[tokio::test]
async fn saving_the_same_text_makes_no_commit() {
    let text = page("Home", "same");
    let test = TestWiki::start(&[("README.md", &text)]).await;
    let before = test.remote(&["rev-parse", "main"]);
    let body = json!({ "markdown": text, "baseBlob": test.blob("").await });
    test.write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert_eq!(test.remote(&["rev-parse", "main"]), before);
}

#[tokio::test]
async fn a_stale_save_merges_with_an_edit_made_elsewhere() {
    let test = TestWiki::start(&[("README.md", &page("Home", "one\n\ntwo\n\nthree"))]).await;
    let blob = test.blob("").await;
    test.commit_outside(&[("README.md", &page("Home", "one\n\ntwo\n\nTHREE"))]);

    let body = json!({ "markdown": page("Home", "ONE\n\ntwo\n\nthree"), "baseBlob": blob });
    let reply = test
        .write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert_eq!(reply["merged"], true);
    assert_eq!(
        test.remote_file("main", "README.md"),
        page("Home", "ONE\n\ntwo\n\nTHREE")
    );
}

#[tokio::test]
async fn an_overlapping_save_changes_nothing_and_returns_both_versions() {
    let old = page("Home", "one");
    let theirs = page("Home", "theirs");
    let test = TestWiki::start(&[("README.md", &old)]).await;
    let blob = test.blob("").await;
    let draft = json!({ "markdown": page("Home", "mine"), "baseBlob": blob });
    test.write(Method::PUT, "kit", "/api/draft?path=", draft.clone())
        .await
        .ok();
    test.commit_outside(&[("README.md", &theirs)]);
    let before = test.remote(&["rev-parse", "main"]);

    let reply = test
        .write(Method::PUT, "kit", "/api/page?path=", draft)
        .await;
    let error = reply.error(409, "CONFLICT");
    assert_eq!(error["data"]["base"], old);
    assert_eq!(error["data"]["current"]["markdown"], theirs);
    assert_eq!(error["data"]["current"]["updatedBy"], "Robin");
    assert_eq!(
        error["data"]["current"]["blob"],
        test.remote(&["rev-parse", "main:README.md"])
    );
    assert_eq!(test.remote(&["rev-parse", "main"]), before);
    let current = test.get("kit", "/api/page?path=").await.ok();
    assert_eq!(current["draft"]["markdown"], page("Home", "mine"));
}

#[tokio::test]
async fn a_push_that_loses_a_race_is_redone_on_the_newer_main() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "old")),
        ("a/README.md", &page("A", "old")),
    ])
    .await;
    let blob = test.blob("").await;
    let start = test.remote(&["rev-parse", "main"]);
    test.commit_outside(&[("a/README.md", &page("A", "won"))]);
    let winner = test.remote(&["rev-parse", "main"]);
    test.remote(&["update-ref", "refs/heads/main", &start]);
    test.remote(&["update-ref", "refs/keep", &winner]);
    test.set_pre_receive_hook(&format!(
        "test -e raced && exit 0\n\
         touch raced\n\
         unset GIT_QUARANTINE_PATH GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES\n\
         git update-ref refs/heads/main {winner}"
    ));

    let body = json!({ "markdown": page("Home", "new"), "baseBlob": blob });
    test.write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert!(test.folder.path().join("remote.git/raced").exists());
    assert_eq!(test.remote_file("main", "README.md"), page("Home", "new"));
    assert_eq!(test.remote_file("main", "a/README.md"), page("A", "won"));
    assert_eq!(test.remote(&["rev-parse", "main~1"]), winner);
}

#[tokio::test]
async fn an_unreachable_remote_leaves_everything_as_it_was() {
    let old = page("Home", "old");
    let test = TestWiki::start(&[("README.md", &old)]).await;
    let blob = test.blob("").await;
    let upload = test
        .upload("kit", "/api/file?path=&name=a.png", b"\x89PNG\r\n\x1a\n")
        .await
        .ok();
    let text = page("Home", "new ![](_files/a.png)");
    let draft = json!({ "markdown": text, "baseBlob": blob });
    test.write(Method::PUT, "kit", "/api/draft?path=", draft.clone())
        .await
        .ok();
    let before = test.clone_git(&["rev-parse", "main"]);
    let remote = test.folder.path().join("remote.git");
    let away = test.folder.path().join("away.git");
    std::fs::rename(&remote, &away).unwrap();

    let reply = test
        .write(Method::PUT, "kit", "/api/page?path=", draft.clone())
        .await;
    reply.error(503, "PUSH_FAILED");
    assert_eq!(test.clone_git(&["rev-parse", "main"]), before);
    assert_eq!(test.clone_git(&["status", "--porcelain"]), "");
    let current = test.get("kit", "/api/page?path=").await.ok();
    assert_eq!(current["markdown"], old);
    assert_eq!(current["draft"]["markdown"], text);
    assert_eq!(current["draft"]["pushed"], false);
    let file = test.get("kit", upload["url"].as_str().unwrap()).await;
    assert_eq!(file.bytes, b"\x89PNG\r\n\x1a\n");
    let health = test.get("kit", "/api/health").await.ok();
    assert!(health["lastFetchError"].is_string());

    std::fs::rename(&away, &remote).unwrap();
    test.write(Method::PUT, "kit", "/api/page?path=", draft)
        .await
        .ok();
    assert_eq!(test.remote_file("main", "README.md"), text);
}

#[tokio::test]
async fn a_refused_push_leaves_everything_as_it_was() {
    let old = page("Home", "old");
    let test = TestWiki::start(&[("README.md", &old)]).await;
    let before = test.clone_git(&["rev-parse", "main"]);
    test.set_pre_receive_hook("exit 1");
    let body = json!({ "markdown": page("Home", "new"), "baseBlob": test.blob("").await });
    let reply = test
        .write(Method::PUT, "kit", "/api/page?path=", body)
        .await;
    reply.error(503, "PUSH_FAILED");
    assert_eq!(test.remote(&["rev-parse", "main"]), before);
    assert_eq!(test.clone_git(&["rev-parse", "main"]), before);
    assert_eq!(test.clone_git(&["status", "--porcelain"]), "");
    let current = test.get("kit", "/api/page?path=").await.ok();
    assert_eq!(current["markdown"], old);
}

#[tokio::test]
async fn concurrent_saves_both_land() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "one\n\ntwo\n\nthree")),
        ("a/README.md", &page("A", "old")),
    ])
    .await;
    let blob = test.blob("").await;
    let first = json!({ "markdown": page("Home", "ONE\n\ntwo\n\nthree"), "baseBlob": blob });
    let second = json!({ "markdown": page("Home", "one\n\ntwo\n\nTHREE"), "baseBlob": blob });
    let third = json!({ "markdown": page("A", "new"), "baseBlob": test.blob("a").await });
    let (first, second, third) = tokio::join!(
        test.write(Method::PUT, "kit", "/api/page?path=", first),
        test.write(Method::PUT, "sam", "/api/page?path=", second),
        test.write(Method::PUT, "sam", "/api/page?path=a", third),
    );
    first.ok();
    second.ok();
    third.ok();
    assert_eq!(
        test.remote_file("main", "README.md"),
        page("Home", "ONE\n\ntwo\n\nTHREE")
    );
    assert_eq!(test.remote_file("main", "a/README.md"), page("A", "new"));
    assert_eq!(test.remote(&["rev-list", "--count", "main"]), "4");
}

#[tokio::test]
async fn drafts_live_on_their_own_branch_and_never_touch_main() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/b/README.md", &page("B", "old")),
        ("a/README.md", &page("A", "x")),
    ])
    .await;
    let main = test.remote(&["rev-parse", "main"]);
    let blob = test.blob("a/b").await;
    let branch = "drafts/kit-example-com/a__b";
    for text in ["first", "second"] {
        let body = json!({ "markdown": page("B", text), "baseBlob": blob });
        test.write(Method::PUT, "kit", "/api/draft?path=a/b", body)
            .await
            .ok();
    }
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(
        test.remote_file(branch, "a/b/README.md"),
        page("B", "second")
    );
    assert_eq!(test.remote(&["rev-parse", &format!("{branch}~1")]), main);
    assert_eq!(test.remote(&["rev-parse", "main"]), main);
    assert_eq!(test.clone_git(&["status", "--porcelain"]), "");

    let mine = test.get("kit", "/api/page?path=a/b").await.ok();
    assert_eq!(mine["markdown"], page("B", "old"));
    assert_eq!(mine["draft"]["markdown"], page("B", "second"));
    assert_eq!(mine["draft"]["baseBlob"], blob);
    assert_eq!(mine["draft"]["parent"], json!(null));
    assert_eq!(mine["draft"]["pushed"], true);
    let theirs = test.get("sam", "/api/page?path=a/b").await.ok();
    assert_eq!(theirs["draft"], json!(null));
    let list = test.get("kit", "/api/drafts").await.ok();
    assert_eq!(list["drafts"][0]["path"], "a/b");
    assert_eq!(list["drafts"][0]["title"], "B");
    assert!(list["drafts"][0].get("draftId").is_none());

    let gone = test
        .write(Method::DELETE, "kit", "/api/draft?path=a/b", json!(null))
        .await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
    let list = test.get("kit", "/api/drafts").await.ok();
    assert_eq!(list["drafts"], json!([]));
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(test.remote(&["for-each-ref", "refs/heads/drafts"]), "");
    assert_eq!(test.remote(&["rev-parse", "main"]), main);
}

#[tokio::test]
async fn a_draft_sits_on_the_commit_its_edit_began_from() {
    let test = TestWiki::start(&[("README.md", &page("Home", "old"))]).await;
    let began = test.remote(&["rev-parse", "main"]);
    let blob = test.blob("").await;
    test.commit_outside(&[("README.md", &page("Home", "newer"))]);
    test.wiki.refresh().await;
    let body = json!({ "markdown": page("Home", "mine"), "baseBlob": blob });
    test.write(Method::PUT, "kit", "/api/draft?path=", body)
        .await
        .ok();
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(
        test.remote(&["rev-parse", "drafts/kit-example-com/_home~1"]),
        began
    );
}

#[tokio::test]
async fn saving_deletes_the_draft_and_commits_its_upload() {
    let test = TestWiki::start(&[("README.md", &page("Home", "old"))]).await;
    let blob = test.blob("").await;
    for name in ["Used Pic.png", "unused.png"] {
        let uri = format!("/api/file?path=&name={}", name.replace(' ', "%20"));
        test.upload("kit", &uri, b"\x89PNG\r\n\x1a\nx").await.ok();
    }
    let body = json!({ "markdown": page("Home", "![](_files/used-pic.png)"), "baseBlob": blob });
    test.write(Method::PUT, "kit", "/api/draft?path=", body.clone())
        .await
        .ok();
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(
        test.remote(&[
            "ls-tree",
            "-r",
            "--name-only",
            "drafts/kit-example-com/_home"
        ]),
        "README.md\n_files/used-pic.png"
    );
    assert_eq!(
        test.remote(&["ls-tree", "-r", "--name-only", "main"]),
        "README.md"
    );

    let saved = test
        .write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert_eq!(saved["page"]["draft"], json!(null));
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(test.remote(&["for-each-ref", "refs/heads/drafts"]), "");
    assert_eq!(
        test.remote(&["ls-tree", "-r", "--name-only", "main"]),
        "README.md\n_files/used-pic.png"
    );
    let again = test
        .upload(
            "sam",
            "/api/file?path=&name=used-pic.png",
            b"\x89PNG\r\n\x1a\ny",
        )
        .await
        .ok();
    assert_eq!(again["markdownPath"], "_files/used-pic-2.png");
}

#[tokio::test]
async fn a_new_page_takes_its_draft_uploads_along() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let svg = b"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>";
    for name in ["map.svg", "unused.svg"] {
        test.upload("kit", &format!("/api/file?draftId=Id-1&name={name}"), svg)
            .await
            .ok();
    }
    let served = test.get("kit", "/files/_drafts/Id-1/map.svg").await;
    assert_eq!(served.bytes, svg);
    let text = page("Trip", "![](_files/map.svg)");
    let draft = json!({ "markdown": text, "parent": "" });
    test.write(Method::PUT, "kit", "/api/draft?draftId=Id-1", draft)
        .await
        .ok();
    test.wiki.push_drafts().await.unwrap();
    let branch = "drafts/kit-example-com/_new__Id-1";
    assert!(
        test.remote(&["ls-tree", "-r", "--name-only", branch])
            .contains("map.svg")
    );
    let stored = test.get("kit", "/api/draft?draftId=Id-1").await.ok();
    assert_eq!(stored["markdown"], text);
    assert_eq!(stored["parent"], "");
    let list = test.get("kit", "/api/drafts").await.ok();
    assert_eq!(list["drafts"][0]["draftId"], "Id-1");
    assert_eq!(list["drafts"][0]["title"], "Trip");

    let body = json!({ "parent": "", "title": "Trip", "markdown": text, "draftId": "Id-1" });
    let created = test
        .write(Method::POST, "kit", "/api/page", body)
        .await
        .ok();
    assert_eq!(created["path"], "trip");
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(
        test.remote(&["ls-tree", "-r", "--name-only", "main"]),
        "README.md\ntrip/README.md\ntrip/_files/map.svg"
    );
    assert_eq!(test.remote(&["for-each-ref", "refs/heads/drafts"]), "");
    let served = test.get("sam", "/files/trip/_files/map.svg").await;
    assert_eq!(served.bytes, svg);
}

#[tokio::test]
async fn discarding_a_new_page_removes_its_uploads() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    test.upload("kit", "/api/file?draftId=1&name=a.txt", b"hi")
        .await
        .ok();
    let uri = "/files/_drafts/1/a.txt";
    assert_eq!(test.get("kit", uri).await.bytes, b"hi");
    test.get("sam", uri).await.error(404, "NOT_FOUND");
    let gone = test
        .write(Method::DELETE, "kit", "/api/draft?draftId=1", json!(null))
        .await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
    test.get("kit", uri).await.error(404, "NOT_FOUND");
}

#[tokio::test]
async fn unpushed_drafts_and_uploads_survive_a_restart_and_a_lost_disk() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    test.upload("kit", "/api/file?path=&name=a.txt", b"hi")
        .await
        .ok();
    let text = page("Home", "[a](_files/a.txt)");
    let body = json!({ "markdown": text, "baseBlob": test.blob("").await });
    test.write(Method::PUT, "kit", "/api/draft?path=", body)
        .await
        .ok();

    let test = TestWiki::open(test.stop(), IdentitySource::Tailscale).await;
    let current = test.get("kit", "/api/page?path=").await.ok();
    assert_eq!(current["draft"]["markdown"], text);
    assert_eq!(current["draft"]["pushed"], false);
    test.wiki.push_drafts().await.unwrap();

    let folder = test.stop();
    std::fs::rename(folder.path().join("clone"), folder.path().join("lost")).unwrap();
    let test = TestWiki::open(folder, IdentitySource::Tailscale).await;
    let current = test.get("kit", "/api/page?path=").await.ok();
    assert_eq!(current["draft"]["markdown"], text);
    assert_eq!(test.get("kit", "/files/_files/a.txt").await.bytes, b"hi");
}

#[tokio::test]
async fn a_move_keeps_links_leading_where_they_led() {
    let code = "`[c](../adobo/README.md)`";
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "[t](food/tacos/README.md)")),
        ("food/README.md", &page("Food", "none")),
        (
            "food/adobo/README.md",
            &page("Adobo", "[s](../tacos/salsa/README.md#hot)"),
        ),
        (
            "food/tacos/README.md",
            &page(
                "Tacos",
                &format!("[a](../adobo/README.md) [s](salsa/README.md) {code}"),
            ),
        ),
        (
            "food/tacos/salsa/README.md",
            &page(
                "Salsa",
                "[up](../README.md) [a](../../adobo/README.md) ![i](_files/i.png)",
            ),
        ),
        ("food/tacos/salsa/_files/i.png", "image"),
        ("work/README.md", &page("Work", "none")),
    ])
    .await;
    let body = json!({ "parent": "work" });
    let reply = test
        .write(Method::POST, "kit", "/api/page/move?path=food/tacos", body)
        .await
        .ok();
    assert_eq!(reply["page"]["path"], "work/tacos");
    assert_eq!(reply["linksUpdated"], 4);
    let read = |file: &str| test.remote_file("main", file);
    assert_eq!(read("README.md"), page("Home", "[t](work/tacos/README.md)"));
    assert_eq!(
        read("food/adobo/README.md"),
        page("Adobo", "[s](../../work/tacos/salsa/README.md#hot)")
    );
    assert_eq!(
        read("work/tacos/README.md"),
        page(
            "Tacos",
            &format!("[a](../../food/adobo/README.md) [s](salsa/README.md) {code}")
        )
    );
    assert_eq!(
        read("work/tacos/salsa/README.md"),
        page(
            "Salsa",
            "[up](../README.md) [a](../../../food/adobo/README.md) ![i](_files/i.png)"
        )
    );
    assert_eq!(read("work/tacos/salsa/_files/i.png"), "image");
    assert_eq!(
        test.remote(&["ls-tree", "-r", "--name-only", "main", "food/tacos"]),
        ""
    );
    assert_eq!(test.remote(&["rev-list", "--count", "main"]), "2");

    let history = test
        .get("kit", "/api/history?path=work/tacos/salsa")
        .await
        .ok();
    let versions = history["versions"].as_array().unwrap();
    assert_eq!(versions.len(), 2);
    let uri = format!(
        "/api/version?path=work/tacos/salsa&sha={}",
        versions[1]["sha"].as_str().unwrap()
    );
    let first = test.get("kit", &uri).await.ok();
    assert_eq!(first["by"], "Robin");
    assert!(
        first["markdown"]
            .as_str()
            .unwrap()
            .contains("(../../adobo/README.md)")
    );
}

#[tokio::test]
async fn a_move_takes_drafts_along() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &page("A", "x")),
        ("a/c/README.md", &page("C", "x")),
        ("b/README.md", &page("B", "x")),
    ])
    .await;
    test.upload("sam", "/api/file?path=a/c&name=n.txt", b"hi")
        .await
        .ok();
    let text = page("C", "[b](../../b/README.md) [n](_files/n.txt)");
    let body = json!({ "markdown": text, "baseBlob": test.blob("a/c").await });
    test.write(Method::PUT, "sam", "/api/draft?path=a/c", body)
        .await
        .ok();
    let body = json!({ "parent": "b", "title": "Z" });
    test.write(Method::POST, "kit", "/api/page/move?path=a", body)
        .await
        .ok();

    let moved = test.get("sam", "/api/page?path=b/z/c").await.ok();
    assert_eq!(
        moved["draft"]["markdown"],
        page("C", "[b](../../README.md) [n](_files/n.txt)")
    );
    assert_eq!(
        test.get("sam", "/files/b/z/c/_files/n.txt").await.bytes,
        b"hi"
    );
    let list = test.get("sam", "/api/drafts").await.ok();
    assert_eq!(list["drafts"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn order_renumbers_only_the_siblings_that_need_it() {
    let numbered = |title: &str, order: u32| {
        format!("---\ntitle: {title}\norder: {order}\nextra:   [1,  2]\n---\nbody  \n")
    };
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &numbered("A", 1)),
        ("b/README.md", &numbered("B", 2)),
        ("c/README.md", &numbered("C", 9)),
        ("x/README.md", &page("X", "x")),
    ])
    .await;
    let body = json!({ "parent": "", "order": 1 });
    test.write(Method::POST, "kit", "/api/page/move?path=x", body)
        .await
        .ok();
    let tree = test.get("kit", "/api/tree").await.ok();
    let paths: Vec<&str> = tree["pages"]
        .as_array()
        .unwrap()
        .iter()
        .map(|page| page["path"].as_str().unwrap())
        .collect();
    assert_eq!(paths, ["", "a", "x", "b", "c"]);
    assert_eq!(
        test.remote(&["diff", "--name-only", "main~1", "main"]),
        "b/README.md\nx/README.md"
    );
    assert_eq!(test.remote_file("main", "b/README.md"), numbered("B", 3));
    let bad = json!({ "parent": "", "order": -1 });
    test.write(Method::POST, "kit", "/api/page/move?path=x", bad)
        .await
        .error(400, "BAD_REQUEST");
}

#[tokio::test]
async fn slugs_avoid_collisions_and_reserved_names() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &page("A", "x")),
        ("a/tea/README.md", &page("Tea", "x")),
        ("tea/README.md", &page("Tea", "x")),
    ])
    .await;
    for (parent, title, path) in [
        ("", "Tea", "tea-2"),
        ("", "API", "api-2"),
        ("", "Files", "files-2"),
        ("a", "Files", "a/files"),
        ("", "Crème: brûlée!", "creme-brulee"),
    ] {
        let markdown = "---\ntitle: other\nkeep: 1\n---\n";
        let body = json!({ "parent": parent, "title": title, "markdown": markdown });
        let created = test
            .write(Method::POST, "kit", "/api/page", body)
            .await
            .ok();
        assert_eq!(created["path"], path);
        assert_eq!(created["title"], title);
        assert!(created["markdown"].as_str().unwrap().contains("keep: 1"));
    }
    let body = json!({ "parent": "" });
    let moved = test
        .write(Method::POST, "kit", "/api/page/move?path=a/tea", body)
        .await
        .ok();
    assert_eq!(moved["page"]["path"], "tea-3");
}

#[tokio::test]
async fn a_page_cannot_move_under_itself() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &page("A", "x")),
        ("a/b/README.md", &page("B", "x")),
        ("ab/README.md", &page("Ab", "x")),
    ])
    .await;
    for (path, parent) in [("a", "a"), ("a", "a/b"), ("", "a")] {
        let uri = format!("/api/page/move?path={path}");
        test.write(Method::POST, "kit", &uri, json!({ "parent": parent }))
            .await
            .error(400, "BAD_REQUEST");
    }
    let body = json!({ "parent": "ab" });
    test.write(Method::POST, "kit", "/api/page/move?path=a", body)
        .await
        .ok();
}

#[tokio::test]
async fn delete_removes_the_page_and_everything_below_it() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &page("A", "x")),
        ("a/_files/x.txt", "x"),
        ("a/b/README.md", &page("B", "x")),
        ("ab/README.md", &page("Ab", "x")),
    ])
    .await;
    let reply = test
        .write(Method::DELETE, "kit", "/api/page?path=a", json!(null))
        .await
        .ok();
    assert_eq!(reply["deleted"], 2);
    assert_eq!(
        test.remote(&["ls-tree", "-r", "--name-only", "main"]),
        "README.md\nab/README.md"
    );
    test.get("kit", "/api/page?path=a/b")
        .await
        .error(404, "NOT_FOUND");
    test.write(Method::DELETE, "kit", "/api/page?path=", json!(null))
        .await
        .error(400, "BAD_REQUEST");
}

#[tokio::test]
async fn bad_paths_never_reach_the_disk() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        (".wiki/import.json", "secret"),
        ("a/README.md", &page("A", "x")),
        ("a/_files/x.txt", "x"),
    ])
    .await;
    for path in [
        "..", "../clone", "a/..", ".wiki", "_files", "A", "a%00", "a%5Cb", "%2e%2e", "/",
    ] {
        test.get("kit", &format!("/api/page?path={path}"))
            .await
            .error(400, "BAD_REQUEST");
        let uri = format!("/api/draft?path={path}");
        test.write(Method::PUT, "kit", &uri, json!({ "markdown": "x" }))
            .await
            .error(400, "BAD_REQUEST");
    }
    for id in ["", "..", "a/b", "a%2Fb", "a.b", "a_b"] {
        let uri = format!("/api/file?draftId={id}&name=x.txt");
        test.upload("kit", &uri, b"x")
            .await
            .error(400, "BAD_REQUEST");
    }
    assert_eq!(test.get("kit", "/files/a/_files/x.txt").await.bytes, b"x");
    for path in [
        ".wiki/import.json",
        "a/README.md",
        "a/_files/../README.md",
        "a/_files/..%2FREADME.md",
        "%2e%2e/remote.git/config",
        "_files/..%5C..%5Cremote.git%5Cconfig",
        "_drafts/../README.md",
        ".git/config",
    ] {
        let reply = test.get("kit", &format!("/files/{path}")).await;
        reply.error(404, "NOT_FOUND");
    }
    let named = test
        .upload("kit", "/api/file?path=a&name=..%2F..%2FREADME.md", b"x")
        .await
        .ok();
    assert_eq!(named["markdownPath"], "_files/readme.md");
    assert_eq!(test.clone_git(&["status", "--porcelain"]), "");
}

#[tokio::test]
async fn writes_from_other_sites_are_refused() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let before = test.remote(&["rev-parse", "main"]);
    let body = json!({ "parent": "", "title": "T", "markdown": "" }).to_string();
    let build = |headers: &[(&str, &str)]| {
        let mut request = Request::builder()
            .method(Method::POST)
            .uri("/api/page")
            .header("content-type", "application/json")
            .header("tailscale-user-login", "kit@example.com")
            .header("tailscale-user-name", "Kit");
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        request.body(Body::from(body.clone())).unwrap()
    };
    let own = ("host", "wiki.example.ts.net");
    for headers in [
        vec![own],
        vec![own, ("x-wiki", "1"), ("origin", "https://evil.example")],
        vec![own, ("x-wiki", "1"), ("origin", "null")],
        vec![
            own,
            ("x-wiki", "1"),
            ("origin", "https://wiki.example.ts.net.evil.example"),
        ],
        vec![("host", "evil.example"), ("x-wiki", "1")],
        vec![("host", "evilts.net"), ("x-wiki", "1")],
        vec![("x-wiki", "1")],
    ] {
        let reply = test.send(build(&headers)).await;
        reply.error(403, "FORBIDDEN");
    }
    assert_eq!(test.remote(&["rev-parse", "main"]), before);
    let rebound = Request::get("/api/tree").header("host", "evil.example");
    let rebound = test.send(rebound.body(Body::empty()).unwrap()).await;
    rebound.error(403, "FORBIDDEN");

    let origin = ("origin", "https://wiki.example.ts.net");
    test.send(build(&[own, ("x-wiki", "1"), origin])).await.ok();
    let local = [
        ("host", "127.0.0.1:5173"),
        ("origin", "http://127.0.0.1:5173"),
        ("x-wiki", "1"),
    ];
    test.send(build(&local)).await.ok();
}

#[tokio::test]
async fn people_come_from_tailscale_or_from_git() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let nobody = Request::get("/api/me").header("host", "localhost");
    let nobody = test.send(nobody.body(Body::empty()).unwrap()).await;
    nobody.error(401, "UNAUTHORIZED");
    let me = test.get("kit", "/api/me").await.ok();
    assert_eq!(
        me,
        json!({ "name": "kit", "email": "kit@example.com", "person": "kit-example-com", "repoUrl": null })
    );
    let encoded = Request::get("/api/me")
        .header("host", "localhost")
        .header("tailscale-user-login", "rene@example.com")
        .header("tailscale-user-name", "=?utf-8?q?Ren=C3=A9e?=");
    let encoded = test.send(encoded.body(Body::empty()).unwrap()).await;
    assert_eq!(encoded.ok()["name"], "Renée");

    test.clone_git(&["config", "user.name", "Local Kit"]);
    test.clone_git(&["config", "user.email", "local@example.com"]);
    let test = TestWiki::open(test.stop(), IdentitySource::Local).await;
    let me = test.get("ignored", "/api/me").await.ok();
    assert_eq!(me["name"], "Local Kit");
    assert_eq!(me["email"], "local@example.com");
}

#[tokio::test]
async fn attachments_cannot_act_as_the_wiki() {
    let svg = "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>";
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("_files/a.svg", svg),
        ("_files/fake.png", "<html><script>alert(1)</script></html>"),
        ("_files/a.pdf", "%PDF-1.7 x"),
    ])
    .await;
    let header =
        |reply: &support::Reply, name: &str| reply.headers[name].to_str().unwrap().to_owned();
    let image = test.get("kit", "/files/_files/a.svg").await;
    assert_eq!(image.bytes, svg.as_bytes());
    assert_eq!(header(&image, "content-type"), "image/svg+xml");
    assert_eq!(header(&image, "x-content-type-options"), "nosniff");
    let policy = header(&image, "content-security-policy");
    assert!(policy.contains("sandbox") && policy.contains("default-src 'none'"));
    assert!(!policy.contains("allow-scripts"));

    let fake = test.get("kit", "/files/_files/fake.png").await;
    assert_eq!(header(&fake, "content-type"), "application/octet-stream");
    assert_eq!(header(&fake, "content-disposition"), "attachment");
    let pdf = test.get("kit", "/files/_files/a.pdf").await;
    assert_eq!(header(&pdf, "content-type"), "application/pdf");

    let part = request(Method::GET, "kit", "/files/_files/a.pdf")
        .header("range", "bytes=0-3")
        .body(Body::empty())
        .unwrap();
    let part = test.send(part).await;
    assert_eq!(part.status, StatusCode::PARTIAL_CONTENT);
    assert_eq!(part.bytes, b"%PDF");
}

#[tokio::test]
async fn line_endings_stay_as_they_are() {
    let windows = page("A", "one\n\ntwo").replace('\n', "\r\n");
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "[a](a/README.md)")),
        ("a/README.md", &windows),
        ("a/_files/x.txt", "1\r\n2\n"),
        ("b/README.md", &page("B", "x")),
    ])
    .await;
    test.commit_outside(&[(".gitattributes", "* text=auto eol=crlf\n")]);
    test.wiki.refresh().await;
    let before = test.remote(&["rev-parse", "main"]);
    let served = test.get("kit", "/files/a/_files/x.txt").await;
    assert_eq!(served.bytes, b"1\r\n2\n");
    let blob = test.blob("a").await;
    let body = json!({ "markdown": page("A", "one\n\ntwo"), "baseBlob": blob });
    test.write(Method::PUT, "kit", "/api/page?path=a", body)
        .await
        .ok();
    assert_eq!(test.remote(&["rev-parse", "main"]), before);

    let body = json!({ "parent": "b" });
    test.write(Method::POST, "kit", "/api/page/move?path=a", body)
        .await
        .ok();
    assert_eq!(test.remote_file("main", "b/a/README.md"), windows);
    assert_eq!(test.remote_file("main", "b/a/_files/x.txt"), "1\r\n2\n");

    let text = page("B", "typed\r\non Windows");
    let body = json!({ "markdown": text, "baseBlob": test.blob("b").await });
    test.write(Method::PUT, "kit", "/api/page?path=b", body)
        .await
        .ok();
    assert_eq!(
        test.remote_file("main", "b/README.md"),
        page("B", "typed\non Windows")
    );
}

#[tokio::test]
async fn oversized_and_empty_uploads_are_refused() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let large = vec![0; 20 * 1024 * 1024 + 1];
    let uri = "/api/file?path=&name=a.bin";
    test.upload("kit", uri, &large)
        .await
        .error(413, "PAYLOAD_TOO_LARGE");
    test.upload("kit", uri, b"").await.error(400, "BAD_REQUEST");
    test.upload("kit", "/api/file?path=missing&name=a.bin", b"x")
        .await
        .error(404, "NOT_FOUND");
    let kept = test.upload("kit", uri, &large[1..]).await.ok();
    assert_eq!(kept["markdownPath"], "_files/a.bin");
}

#[tokio::test]
async fn unknown_routes_and_bad_bodies_use_the_error_form() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    test.get("kit", "/api/nothing")
        .await
        .error(404, "NOT_FOUND");
    test.write(Method::DELETE, "kit", "/api/me", json!(null))
        .await
        .error(405, "METHOD_NOT_SUPPORTED");
    test.write(Method::POST, "kit", "/api/page", json!({ "parent": 1 }))
        .await
        .error(400, "BAD_REQUEST");
    test.get("kit", "/api/page").await.error(400, "BAD_REQUEST");
    test.get("kit", "/api/draft?path=&draftId=a")
        .await
        .error(400, "BAD_REQUEST");
    let large = json!({ "markdown": "x".repeat(6 * 1024 * 1024), "baseBlob": "x" });
    test.write(Method::PUT, "kit", "/api/page?path=", large)
        .await
        .error(413, "PAYLOAD_TOO_LARGE");
}

#[tokio::test]
async fn tree_and_search_leave_out_what_is_not_a_page() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        (".wiki/README.md", "x"),
        ("_drafts/README.md", "x"),
        ("a/README.md", "---\ntitle: Group\n---\n"),
        ("a/_files/README.md", "x"),
        ("a/notes.md", "x"),
    ])
    .await;
    let tree = test.get("kit", "/api/tree").await.ok();
    assert_eq!(tree["head"], test.remote(&["rev-parse", "main"]));
    let pages = tree["pages"].as_array().unwrap();
    assert_eq!(pages.len(), 2);
    assert_eq!(pages[1]["title"], "Group");
    assert_eq!(pages[1]["empty"], true);
    assert_eq!(pages[1]["order"], json!(null));
    assert_eq!(pages[1]["updatedBy"], "Robin");
    let search = test.get("kit", "/api/search-index").await.ok();
    assert_eq!(search["pages"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn a_repository_the_server_did_not_clone_is_refused_untouched() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let theirs = test.folder.path().join("outside");
    let work = theirs.join("README.md");
    std::fs::write(&work, "unsaved work").unwrap();
    let open = |docs_dir: &Path| {
        let config = Config {
            docs_dir: docs_dir.to_owned(),
            docs_remote: None,
            bind: "127.0.0.1:0".parse().unwrap(),
            identity: IdentitySource::Tailscale,
        };
        async move {
            Wiki::open(&config)
                .await
                .err()
                .map(|error| error.to_string())
        }
    };
    assert!(open(&theirs).await.unwrap().contains("did not clone"));
    assert_eq!(std::fs::read_to_string(&work).unwrap(), "unsaved work");
    let running = test.folder.path().join("clone");
    assert!(
        open(&running)
            .await
            .unwrap()
            .contains("another wiki server")
    );
}

#[tokio::test]
async fn a_page_that_is_not_utf8_cannot_be_opened_or_erased() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let latin = b"---\ntitle: A\n---\n\ncaf\xe9\n";
    test.commit_outside(&[("a/README.md", latin)]);
    test.wiki.refresh().await;
    let before = test.remote(&["rev-parse", "main"]);
    test.get("kit", "/api/page?path=a")
        .await
        .error(422, "NOT_UTF8");
    let blob = test.remote(&["rev-parse", "main:a/README.md"]);
    let sha = format!("/api/version?path=a&sha={before}");
    test.get("kit", &sha).await.error(422, "NOT_UTF8");
    for base in [blob, "0".repeat(40)] {
        let body = json!({ "markdown": page("A", "typed"), "baseBlob": base });
        test.write(Method::PUT, "kit", "/api/page?path=a", body)
            .await
            .error(422, "NOT_UTF8");
    }
    let body = json!({ "parent": "", "title": "B" });
    test.write(Method::POST, "kit", "/api/page/move?path=a", body)
        .await
        .error(422, "NOT_UTF8");
    assert_eq!(test.remote(&["rev-parse", "main"]), before);
}

#[tokio::test]
async fn an_upload_never_replaces_a_file_that_arrived_first() {
    let test = TestWiki::start(&[("README.md", &page("Home", "one\n\ntwo\n\nthree"))]).await;
    let blob = test.blob("").await;
    test.upload("kit", "/api/file?path=&name=a.txt", b"mine")
        .await
        .ok();
    let theirs = page("Home", "[theirs](_files/a.txt)\n\ntwo\n\nthree");
    test.commit_outside(&[("README.md", theirs.as_str()), ("_files/a.txt", "theirs")]);
    let mine = page("Home", "one\n\ntwo\n\n[mine](_files/a.txt)");
    let body = json!({ "markdown": mine, "baseBlob": blob });
    let reply = test
        .write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert_eq!(reply["merged"], true);
    assert_eq!(
        test.remote_file("main", "README.md"),
        page(
            "Home",
            "[theirs](_files/a.txt)\n\ntwo\n\n[mine](_files/a-2.txt)"
        )
    );
    assert_eq!(test.remote_file("main", "_files/a.txt"), "theirs");
    assert_eq!(test.remote_file("main", "_files/a-2.txt"), "mine");
}

#[tokio::test]
async fn an_unused_upload_does_not_take_over_links_to_a_newer_file() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    test.upload("kit", "/api/file?path=&name=a.txt", b"mine")
        .await
        .ok();
    let theirs = page("Home", "[theirs](_files/a.txt)");
    test.commit_outside(&[("README.md", theirs.as_str()), ("_files/a.txt", "theirs")]);
    test.wiki.refresh().await;
    let edited = theirs.replace("Home", "House");
    let body = json!({ "markdown": edited, "baseBlob": test.blob("").await });
    test.write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert_eq!(test.remote_file("main", "README.md"), edited);
    assert_eq!(test.remote_file("main", "_files/a.txt"), "theirs");
}

#[tokio::test]
async fn pages_never_land_on_the_draft_of_a_deleted_page() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &page("A", "x")),
        ("tea/README.md", &page("Tea", "x")),
        ("tea/oolong/README.md", &page("Oolong", "x")),
    ])
    .await;
    for path in ["a", "tea/oolong"] {
        let body =
            json!({ "markdown": format!("unsaved {path}"), "baseBlob": test.blob(path).await });
        let uri = format!("/api/draft?path={path}");
        test.write(Method::PUT, "kit", &uri, body).await.ok();
    }
    test.write(Method::DELETE, "sam", "/api/page?path=tea", json!(null))
        .await
        .ok();
    let body = json!({ "parent": "", "title": "Tea", "markdown": "" });
    let created = test
        .write(Method::POST, "sam", "/api/page", body)
        .await
        .ok();
    assert_eq!(created["path"], "tea-2");
    let body = json!({ "parent": "", "title": "Tea" });
    let moved = test
        .write(Method::POST, "kit", "/api/page/move?path=a", body)
        .await
        .ok();
    assert_eq!(moved["page"]["path"], "tea-3");
    assert_eq!(moved["page"]["draft"]["markdown"], "unsaved a");
    let kept = test.get("kit", "/api/draft?path=tea/oolong").await.ok();
    assert_eq!(kept["markdown"], "unsaved tea/oolong");
}

#[tokio::test]
async fn a_discarded_draft_never_returns() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let body = json!({ "markdown": "mine", "baseBlob": test.blob("").await });
    test.write(Method::PUT, "kit", "/api/draft?path=", body)
        .await
        .ok();
    test.wiki.push_drafts().await.unwrap();
    let body = json!({ "markdown": "mine again", "baseBlob": test.blob("").await });
    test.write(Method::PUT, "kit", "/api/draft?path=", body)
        .await
        .ok();
    test.set_pre_receive_hook("exit 1");
    assert!(test.wiki.push_drafts().await.is_err());
    test.set_pre_receive_hook("exit 0");
    // The remote has the new draft after all, as when only the reply was lost.
    let branch = "refs/heads/drafts/kit-example-com/_home";
    let remote = test.folder.path().join("remote.git");
    test.clone_git(&["push", "-qf", remote.to_str().unwrap(), branch]);
    let gone = test
        .write(Method::DELETE, "kit", "/api/draft?path=", json!(null))
        .await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(test.remote(&["for-each-ref", "refs/heads/drafts"]), "");
    let folder = test.stop();
    std::fs::rename(folder.path().join("clone"), folder.path().join("lost")).unwrap();
    let test = TestWiki::open(folder, IdentitySource::Tailscale).await;
    let current = test.get("kit", "/api/page?path=").await.ok();
    assert_eq!(current["draft"], json!(null));
}

#[tokio::test]
async fn pushing_drafts_deletes_nothing_but_discarded_drafts() {
    let setup = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    for branch in [
        "feature",
        "drafts-old",
        "drafts/hand-made",
        "drafts/kit-example-com/_home",
    ] {
        setup.remote(&["branch", branch, "main"]);
    }
    setup.remote(&["tag", "v1", "main"]);
    let before = setup.remote(&["for-each-ref"]);
    let folder = setup.stop();
    std::fs::rename(folder.path().join("clone"), folder.path().join("lost")).unwrap();

    let test = TestWiki::open(folder, IdentitySource::Tailscale).await;
    test.wiki.push_drafts().await.unwrap();
    assert_eq!(test.remote(&["for-each-ref"]), before);
    let gone = test
        .write(Method::DELETE, "kit", "/api/draft?path=", json!(null))
        .await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
    test.wiki.push_drafts().await.unwrap();
    let after = test.remote(&["for-each-ref"]);
    let kept: Vec<&str> = before
        .lines()
        .filter(|line| !line.ends_with("drafts/kit-example-com/_home"))
        .collect();
    assert_eq!(after.lines().collect::<Vec<_>>(), kept);
}

#[tokio::test]
async fn a_clone_without_its_drafts_restored_is_never_used() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    test.remote(&["branch", "drafts/kit-example-com/_home", "main"]);
    test.clone_git(&["config", "--unset", "wiki.draftsRestored"]);
    let folder = test.stop();
    let mut config = Config {
        docs_dir: folder.path().join("clone"),
        docs_remote: None,
        bind: "127.0.0.1:0".parse().unwrap(),
        identity: IdentitySource::Tailscale,
    };
    assert!(Wiki::open(&config).await.is_err());

    // A server killed while cloning leaves this folder.
    let unfinished = folder.path().join("fresh.cloning");
    std::fs::create_dir_all(unfinished.join(".git")).unwrap();
    std::fs::write(unfinished.join(".git/half"), "x").unwrap();
    config.docs_dir = folder.path().join("fresh");
    let remote = folder.path().join("remote.git");
    config.docs_remote = Some(remote.to_str().unwrap().to_owned());
    let wiki = Wiki::open(&config).await.unwrap();
    assert!(!unfinished.exists());
    wiki.push_drafts().await.unwrap();
    drop(wiki);
    let branch = remote.join("refs/heads/drafts/kit-example-com/_home");
    assert!(branch.exists());

    config.docs_remote = Some(folder.path().join("outside").to_str().unwrap().to_owned());
    assert!(Wiki::open(&config).await.is_err());
}

#[tokio::test]
async fn files_left_by_a_killed_git_block_nothing() {
    let test = TestWiki::start(&[("README.md", &page("Home", "old"))]).await;
    let git_dir = test.folder.path().join("clone/.git");
    let leftovers = [
        "config.lock",
        "index.lock",
        "packed-refs.lock",
        "packed-refs.new",
        "refs/heads/main.lock",
        "refs/remotes/origin/main.lock",
        "objects/pack/tmp_pack_x",
        "objects/tmp_obj_x",
    ];
    let leave = || {
        for name in leftovers {
            std::fs::write(git_dir.join(name), "").unwrap();
        }
    };
    leave();
    test.commit_outside(&[("_files/x.txt", "x")]);
    let body = json!({ "markdown": page("Home", "new"), "baseBlob": test.blob("").await });
    test.write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert_eq!(test.clone_git(&["status", "--porcelain"]), "");
    assert_eq!(
        test.clone_git(&["rev-parse", "main"]),
        test.remote(&["rev-parse", "main"])
    );

    leave();
    let test = TestWiki::open(test.stop(), IdentitySource::Tailscale).await;
    for name in leftovers {
        assert!(!git_dir.join(name).exists(), "{name}");
    }
    assert_eq!(test.get("kit", "/files/_files/x.txt").await.bytes, b"x");
}

#[tokio::test]
async fn two_branches_may_rename_one_page_differently() {
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &page("A", &"text ".repeat(50))),
    ])
    .await;
    test.outside_git(&["checkout", "-q", "-b", "other"]);
    test.outside_git(&["mv", "a", "b"]);
    test.outside_git(&["commit", "-q", "-m", "a to b"]);
    test.outside_git(&["checkout", "-q", "main"]);
    test.outside_git(&["mv", "a", "c"]);
    test.outside_git(&["commit", "-q", "-m", "a to c"]);
    test.outside_git(&["merge", "-q", "-s", "ours", "-m", "merge", "other"]);
    test.outside_git(&["checkout", "other", "--", "b"]);
    test.outside_git(&["commit", "-q", "--amend", "-m", "merge"]);
    test.outside_git(&["push", "-q", "origin", "main"]);
    test.wiki.refresh().await;
    let test = TestWiki::open(test.stop(), IdentitySource::Tailscale).await;
    for path in ["b", "c"] {
        let found = test
            .get("kit", &format!("/api/page?path={path}"))
            .await
            .ok();
        assert_eq!(found["updatedBy"], "Robin");
    }
}

#[tokio::test]
async fn a_save_answers_while_a_slow_fetch_goes_on() {
    let test = TestWiki::start(&[("README.md", &page("Home", "old"))]).await;
    let blob = test.blob("").await;
    let slow = "sleep 24; git-upload-pack";
    test.clone_git(&["config", "remote.origin.uploadpack", slow]);
    let body = json!({ "markdown": page("Home", "new"), "baseBlob": blob });
    test.write(Method::PUT, "kit", "/api/page?path=", body.clone())
        .await
        .error(503, "PUSH_FAILED");
    test.write(Method::PUT, "kit", "/api/page?path=", body)
        .await
        .ok();
    assert_eq!(test.remote_file("main", "README.md"), page("Home", "new"));
}

#[tokio::test]
async fn the_longest_page_path_can_hold_a_draft_and_an_upload() {
    let path = format!("{}/{}", "a".repeat(124), "b".repeat(124));
    let test = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("c/README.md", &page("C", "x")),
        (&format!("{path}/README.md"), &page("Long", "x")),
        (
            &format!("{}/README.md", "a".repeat(124)),
            &page("Parent", "x"),
        ),
    ])
    .await;
    let upload = format!("/api/file?path={path}&name=a.txt");
    test.upload("kit", &upload, b"hi").await.ok();
    let text = page("Long", "[a](_files/a.txt)");
    let body = json!({ "markdown": text, "baseBlob": test.blob(&path).await });
    let uri = format!("/api/draft?path={path}");
    test.write(Method::PUT, "kit", &uri, body.clone())
        .await
        .ok();
    test.wiki.push_drafts().await.unwrap();
    let uri = format!("/api/page?path={path}");
    test.write(Method::PUT, "kit", &uri, body).await.ok();
    assert_eq!(
        test.remote_file("main", &format!("{path}/_files/a.txt")),
        "hi"
    );
    let uri = format!("/api/page/move?path={}", "a".repeat(124));
    test.write(Method::POST, "kit", &uri, json!({ "parent": "c" }))
        .await
        .error(400, "BAD_REQUEST");
}

#[tokio::test]
async fn git_flushes_what_it_commits_to_the_disk() {
    let test = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    assert_eq!(test.clone_git(&["config", "core.fsync"]), "added,reference");
}

#[tokio::test]
async fn two_servers_keep_each_others_drafts() {
    let first = TestWiki::start(&[
        ("README.md", &page("Home", "x")),
        ("a/README.md", &page("A", "x")),
    ])
    .await;
    let second = first.open_beside().await;
    for (server, person) in [(&first, "kit"), (&second, "sam")] {
        for path in ["", "a"] {
            let text = format!("{person} {path}");
            let body = json!({ "markdown": text, "baseBlob": server.blob(path).await });
            let uri = format!("/api/draft?path={path}");
            server.write(Method::PUT, person, &uri, body).await.ok();
        }
        server.wiki.push_drafts().await.unwrap();
    }
    for (server, person) in [(&first, "kit"), (&second, "sam")] {
        let gone = server
            .write(Method::DELETE, person, "/api/draft?path=a", json!(null))
            .await;
        assert_eq!(gone.status, StatusCode::NO_CONTENT);
        server.wiki.push_drafts().await.unwrap();
    }
    first.wiki.push_drafts().await.unwrap();
    assert_eq!(
        first.remote(&["for-each-ref", "--format=%(refname)", "refs/heads/drafts"]),
        "refs/heads/drafts/kit-example-com/_home\nrefs/heads/drafts/sam-example-com/_home"
    );
}

#[tokio::test]
async fn a_newer_draft_from_another_server_is_never_replaced_or_deleted() {
    let first = TestWiki::start(&[("README.md", &page("Home", "x"))]).await;
    let write = async |server: &TestWiki, text: &str| {
        let body = json!({ "markdown": text, "baseBlob": server.blob("").await });
        server
            .write(Method::PUT, "kit", "/api/draft?path=", body)
            .await
            .ok();
    };
    write(&first, "first").await;
    first.wiki.push_drafts().await.unwrap();
    let second = first.open_beside().await;
    write(&second, "second").await;
    second.wiki.push_drafts().await.unwrap();
    let branch = "drafts/kit-example-com/_home";
    assert_eq!(first.remote_file(branch, "README.md"), "second");

    write(&first, "third").await;
    first.wiki.push_drafts().await.unwrap();
    assert_eq!(first.remote_file(branch, "README.md"), "second");
    let kept = first.get("kit", "/api/page?path=").await.ok();
    assert_eq!(kept["draft"]["markdown"], "third");
    assert_eq!(kept["draft"]["pushed"], false);

    let gone = first
        .write(Method::DELETE, "kit", "/api/draft?path=", json!(null))
        .await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
    first.wiki.push_drafts().await.unwrap();
    assert_eq!(first.remote_file(branch, "README.md"), "second");
}

use std::fmt;

use serde::{Deserialize, Deserializer, de::Error};

const MAX_SLUG: usize = 60;
const MAX_PATH: usize = 400;

/// A page's folder path, checked against the slug rule. The home page is "".
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PagePath(String);

impl PagePath {
    pub fn parse(text: &str) -> Option<Self> {
        let valid = text.is_empty() || (text.len() <= MAX_PATH && text.split('/').all(is_slug));
        valid.then(|| Self(text.to_owned()))
    }

    /// The page a repository file is the text of.
    pub fn of_file(file: &str) -> Option<Self> {
        if file == "README.md" {
            return Self::parse("");
        }
        let folder = file.strip_suffix("/README.md")?;
        if folder.is_empty() {
            return None;
        }
        Self::parse(folder)
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn is_home(&self) -> bool {
        self.0.is_empty()
    }

    pub fn file(&self) -> String {
        self.join("README.md")
    }

    pub fn attachments_folder(&self) -> String {
        self.join("_files")
    }

    pub fn child(&self, slug: &str) -> Self {
        Self(self.join(slug))
    }

    pub fn slug(&self) -> &str {
        self.0.rsplit('/').next().unwrap_or_default()
    }

    /// `None` for the home page only.
    pub fn parent(&self) -> Option<Self> {
        if self.is_home() {
            return None;
        }
        let parent = self.0.rsplit_once('/').map_or("", |(parent, _)| parent);
        Some(Self(parent.to_owned()))
    }

    /// The path after `from`, which is this page or one above it, became `to`.
    pub fn moved(&self, from: &Self, to: &Self) -> Option<Self> {
        if !is_within(&self.0, &from.0) {
            return None;
        }
        Some(Self(format!("{}{}", to.0, &self.0[from.0.len()..])))
    }

    fn join(&self, name: &str) -> String {
        match self.is_home() {
            true => name.to_owned(),
            false => format!("{}/{name}", self.0),
        }
    }
}

impl fmt::Display for PagePath {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for PagePath {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let text = String::deserialize(deserializer)?;
        Self::parse(&text).ok_or_else(|| D::Error::custom("not a valid page path"))
    }
}

/// The browser's name for a page that does not exist yet.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct DraftId(String);

impl DraftId {
    pub fn parse(text: &str) -> Option<Self> {
        let valid = (1..=64).contains(&text.len())
            && text
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-');
        valid.then(|| Self(text.to_owned()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for DraftId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let text = String::deserialize(deserializer)?;
        Self::parse(&text).ok_or_else(|| D::Error::custom("not a valid draftId"))
    }
}

/// An attachment name this server made: a slug, then at most one extension.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct FileName(String);

impl FileName {
    pub fn parse(text: &str) -> Option<Self> {
        let (stem, extension) = text.split_once('.').unwrap_or((text, "a"));
        let valid = is_slug(stem)
            && text.len() <= 100
            && !extension.is_empty()
            && extension
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit());
        valid.then(|| Self(text.to_owned()))
    }

    /// `extension` replaces the one in `name` when the bytes prove another type.
    pub fn from_upload(name: &str, extension: Option<&str>) -> Self {
        let name = name.rsplit(['/', '\\']).next().unwrap_or_default();
        let (stem, own) = name.rsplit_once('.').unwrap_or((name, ""));
        let own: String = own
            .chars()
            .filter(char::is_ascii_alphanumeric)
            .take(10)
            .collect::<String>()
            .to_ascii_lowercase();
        let extension = extension.unwrap_or(&own);
        let stem = to_slug(stem, "file");
        match extension {
            "" => Self(stem),
            _ => Self(format!("{stem}.{extension}")),
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// This name, or the first of `-2`, `-3`… that is not taken.
    pub fn free(&self, taken: impl Fn(&str) -> bool) -> Self {
        let (stem, extension) = match self.0.split_once('.') {
            Some((stem, extension)) => (stem, format!(".{extension}")),
            None => (self.0.as_str(), String::new()),
        };
        let stem = to_free_name(stem, |stem| taken(&format!("{stem}{extension}")));
        Self(format!("{stem}{extension}"))
    }
}

/// Whether `path` is `folder` or below it.
pub fn is_within(path: &str, folder: &str) -> bool {
    folder.is_empty()
        || path
            .strip_prefix(folder)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
}

pub fn to_slug(title: &str, fallback: &str) -> String {
    let mut slug = slug::slugify(title);
    if slug.len() > MAX_SLUG {
        let cut = slug[..=MAX_SLUG].rfind('-').unwrap_or(MAX_SLUG);
        slug.truncate(cut);
    }
    if slug.is_empty() {
        return fallback.to_owned();
    }
    if is_windows_device(&slug) {
        slug.push_str("-page");
    }
    slug
}

pub fn to_free_name(name: &str, taken: impl Fn(&str) -> bool) -> String {
    if !taken(name) {
        return name.to_owned();
    }
    (2u32..)
        .map(|number| format!("{name}-{number}"))
        .find(|candidate| !taken(candidate))
        .expect("numbers do not run out")
}

fn is_slug(text: &str) -> bool {
    text.split('-').all(|word| {
        !word.is_empty()
            && word
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
    })
}

// Windows cannot create a file or folder with these names.
fn is_windows_device(name: &str) -> bool {
    matches!(name, "con" | "prn" | "aux" | "nul")
        || (name.len() == 4
            && (name.starts_with("com") || name.starts_with("lpt"))
            && name.as_bytes()[3].is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn page_paths_follow_the_slug_rule() {
        for good in ["", "cooking", "cooking/birria-tacos", "a1/2-b"] {
            assert!(PagePath::parse(good).is_some(), "{good}");
        }
        for bad in [
            "..", "a/../b", "/a", "a/", "a//b", "A", "a_b", "-a", "a-", "a--b", ".git", "_files",
            "a\\b", "a b", "a\0", "c:", "a/.wiki", "é", "a.b", "%2e%2e",
        ] {
            assert!(PagePath::parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn upload_names_become_safe_names() {
        let name = |text, extension| FileName::from_upload(text, extension).as_str().to_owned();
        assert_eq!(name("My Photo (1).JPG", None), "my-photo-1.jpg");
        assert_eq!(name("../../evil.sh", None), "evil.sh");
        assert_eq!(name("C:\\x\\cat.jpg", Some("png")), "cat.png");
        assert_eq!(name("日", Some("png")).split('.').count(), 2);
        assert_eq!(name("...", None), "file");
        assert_eq!(name("aux.txt", None), "aux-page.txt");
        for bad in ["..", ".", "", "a/b", "a.b.c", ".a", "A.png", "a."] {
            assert!(FileName::parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn taken_names_get_a_number() {
        let taken = ["a.png", "a-2.png"];
        let free = FileName::parse("a.png")
            .unwrap()
            .free(|name| taken.contains(&name));
        assert_eq!(free.as_str(), "a-3.png");
    }

    #[test]
    fn long_titles_are_cut_at_a_word() {
        let slug = to_slug(&"word ".repeat(40), "page");
        assert!(slug.len() <= MAX_SLUG && slug.ends_with("word"));
        assert_eq!(to_slug("!!!", "page"), "page");
    }
}

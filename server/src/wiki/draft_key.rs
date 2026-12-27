use crate::{
    error::{ApiError, ApiResult},
    pages::{DraftId, PagePath},
};

const HOME: &str = "_home";
const NEW: &str = "_new__";

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum DraftTarget {
    Page(PagePath),
    New(DraftId),
}

impl DraftTarget {
    pub fn from_query(path: Option<PagePath>, draft_id: Option<DraftId>) -> ApiResult<Self> {
        match (path, draft_id) {
            (Some(path), None) => Ok(Self::Page(path)),
            (None, Some(id)) => Ok(Self::New(id)),
            _ => Err(ApiError::bad_request("Give either path or draftId.")),
        }
    }
}

/// Whose draft it is and of what.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct DraftKey {
    /// A person's slug.
    pub person: String,
    pub target: DraftTarget,
}

impl DraftKey {
    /// `<person>/<name>`. No slug has an underscore, so no two targets share a name.
    pub fn name(&self) -> String {
        let name = match &self.target {
            DraftTarget::Page(path) if path.is_home() => HOME.to_owned(),
            DraftTarget::Page(path) => path.as_str().replace('/', "__"),
            DraftTarget::New(id) => format!("{NEW}{}", id.as_str()),
        };
        format!("{}/{name}", self.person)
    }

    pub fn from_name(name: &str) -> Option<Self> {
        let (person, name) = name.split_once('/')?;
        let target = match name.strip_prefix(NEW) {
            Some(id) => DraftTarget::New(DraftId::parse(id)?),
            None if name == HOME => DraftTarget::Page(PagePath::parse("")?),
            None => DraftTarget::Page(PagePath::parse(&name.replace("__", "/"))?),
        };
        Some(Self {
            person: person.to_owned(),
            target,
        })
    }

    /// The draft's text in its own branch.
    pub fn file(&self) -> String {
        match &self.target {
            DraftTarget::Page(path) => path.file(),
            DraftTarget::New(id) => format!("_drafts/{}/README.md", id.as_str()),
        }
    }

    /// Where its uploads are in its own branch.
    pub fn attachments_folder(&self) -> String {
        match &self.target {
            DraftTarget::Page(path) => path.attachments_folder(),
            DraftTarget::New(id) => format!("_drafts/{}/_files", id.as_str()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_reversible_and_distinct() {
        let page = |path| DraftTarget::Page(PagePath::parse(path).unwrap());
        let targets = [
            page(""),
            page("home"),
            page("new/abc"),
            page("cooking/birria-tacos"),
            DraftTarget::New(DraftId::parse("abc").unwrap()),
        ];
        let mut names = Vec::new();
        for target in targets {
            let key = DraftKey {
                person: "kit".into(),
                target,
            };
            assert_eq!(DraftKey::from_name(&key.name()), Some(key.clone()));
            names.push(key.name());
        }
        names.sort();
        names.dedup();
        assert_eq!(names.len(), 5);
        assert!(names.contains(&"kit/cooking__birria-tacos".to_owned()));
    }
}

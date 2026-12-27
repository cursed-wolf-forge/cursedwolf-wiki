use std::ops::Range;

use yaml_rust2::{Yaml, YamlLoader};

// JavaScript cannot hold larger integers exactly.
const MAX_JSON_INTEGER: u64 = (1 << 53) - 1;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct FrontMatter {
    pub title: Option<String>,
    pub order: Option<i64>,
    /// Where the page's body starts.
    pub body: usize,
}

pub fn parse_front_matter(markdown: &str) -> FrontMatter {
    let Some(block) = find_block(markdown) else {
        return FrontMatter::default();
    };
    let documents = YamlLoader::load_from_str(&markdown[block.yaml]).unwrap_or_default();
    let field = |key: &str| {
        let fields = documents.first()?.as_hash()?;
        fields.get(&Yaml::String(key.to_owned()))
    };
    let title = match field("title") {
        Some(Yaml::String(text) | Yaml::Real(text)) => Some(text.trim().to_owned()),
        Some(Yaml::Integer(number)) => Some(number.to_string()),
        Some(Yaml::Boolean(value)) => Some(value.to_string()),
        _ => None,
    };
    FrontMatter {
        title: title.filter(|title| !title.is_empty()),
        order: field("order")
            .and_then(Yaml::as_i64)
            .filter(|order| order.unsigned_abs() <= MAX_JSON_INTEGER),
        body: block.body,
    }
}

/// Changes the title and leaves every other byte alone. `None` when the front
/// matter is not YAML this can safely edit.
pub fn set_title(markdown: &str, title: &str) -> Option<String> {
    if parse_front_matter(markdown).title.as_deref() == Some(title) {
        return Some(markdown.to_owned());
    }
    let edited = set_field(markdown, "title", &to_yaml_string(title));
    (parse_front_matter(&edited).title.as_deref() == Some(title)).then_some(edited)
}

/// Like `set_title`, for the order.
pub fn set_order(markdown: &str, order: i64) -> Option<String> {
    if parse_front_matter(markdown).order == Some(order) {
        return Some(markdown.to_owned());
    }
    let edited = set_field(markdown, "order", &order.to_string());
    (parse_front_matter(&edited).order == Some(order)).then_some(edited)
}

struct Block {
    yaml: Range<usize>,
    body: usize,
}

fn find_block(markdown: &str) -> Option<Block> {
    let mut at = if markdown.starts_with('\u{feff}') {
        3
    } else {
        0
    };
    let mut lines = markdown[at..].split_inclusive('\n');
    let opening = lines.next()?;
    if opening.trim_end() != "---" || !opening.ends_with('\n') {
        return None;
    }
    at += opening.len();
    let start = at;
    for line in lines {
        let next = at + line.len();
        if line.trim_end() == "---" {
            return Some(Block {
                yaml: start..at,
                body: next,
            });
        }
        at = next;
    }
    None
}

fn set_field(markdown: &str, key: &str, value: &str) -> String {
    let Some(block) = find_block(markdown) else {
        let gap = if markdown.is_empty() { "" } else { "\n" };
        return format!("---\n{key}: {value}\n---\n{gap}{markdown}");
    };
    let yaml = &markdown[block.yaml.clone()];
    let newline = if yaml.contains("\r\n") { "\r\n" } else { "\n" };
    let line = format!("{key}: {value}{newline}");
    let range = match find_field(yaml, key) {
        Some(field) => block.yaml.start + field.start..block.yaml.start + field.end,
        None => block.yaml.end..block.yaml.end,
    };
    format!(
        "{}{line}{}",
        &markdown[..range.start],
        &markdown[range.end..]
    )
}

/// The lines of a top-level field, with the indented lines that continue it.
fn find_field(yaml: &str, key: &str) -> Option<Range<usize>> {
    let mut at = 0;
    let mut found: Option<Range<usize>> = None;
    for line in yaml.split_inclusive('\n') {
        let next = at + line.len();
        if let Some(field) = &mut found {
            if !line.starts_with([' ', '\t']) {
                break;
            }
            field.end = next;
        } else if line
            .strip_prefix(key)
            .is_some_and(|rest| rest.trim_start().starts_with(':'))
        {
            found = Some(at..next);
        }
        at = next;
    }
    found
}

fn to_yaml_string(text: &str) -> String {
    let plain = text.starts_with(|first: char| first.is_alphabetic())
        && !text.ends_with(char::is_whitespace)
        && text
            .chars()
            .all(|c| c.is_alphanumeric() || " -_.,()/&'!?+".contains(c))
        && matches!(
            YamlLoader::load_from_str(text).as_deref(),
            Ok([Yaml::String(parsed)]) if parsed == text
        )
        && !["yes", "no", "on", "off", "y", "n"].contains(&text.to_lowercase().as_str());
    match plain {
        true => text.to_owned(),
        // JSON strings are YAML strings.
        false => serde_json::Value::from(text).to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_title_and_order() {
        let page = "---\ntitle: \"Tacos: a guide\"\norder: 3\nx: [1]\n---\n\n## Hi\n";
        let front = parse_front_matter(page);
        assert_eq!(front.title.as_deref(), Some("Tacos: a guide"));
        assert_eq!(front.order, Some(3));
        assert_eq!(&page[front.body..], "\n## Hi\n");
        assert_eq!(parse_front_matter("## Hi\n"), FrontMatter::default());
        let folded = "---\ntitle: a long\n  title\n---\n";
        assert_eq!(
            parse_front_matter(folded).title.as_deref(),
            Some("a long title")
        );
    }

    #[test]
    fn edits_only_the_named_field() {
        let page = "---\n# note\ntitle:   Old\n  title\nodd:   {a: 1}   \n---\nbody  \r\nend";
        assert_eq!(
            set_title(page, "New: one").unwrap(),
            "---\n# note\ntitle: \"New: one\"\nodd:   {a: 1}   \n---\nbody  \r\nend"
        );
        assert_eq!(
            set_order(page, 4).unwrap(),
            "---\n# note\ntitle:   Old\n  title\nodd:   {a: 1}   \norder: 4\n---\nbody  \r\nend"
        );
    }

    #[test]
    fn keeps_windows_line_endings() {
        let page = "---\r\ntitle: A\r\n---\r\nbody\r\n";
        assert_eq!(
            set_title(page, "B").unwrap(),
            "---\r\ntitle: B\r\n---\r\nbody\r\n"
        );
    }

    #[test]
    fn adds_front_matter_when_there_is_none() {
        assert_eq!(
            set_title("## Hi\n", "A").unwrap(),
            "---\ntitle: A\n---\n\n## Hi\n"
        );
    }

    #[test]
    fn titles_that_look_like_other_yaml_survive() {
        for title in [
            "true", "No", "12", "1.5", "- a", "a # b", "a: b", "~", "null", "\"q\"", "it's", "é",
            "@x",
        ] {
            let page = set_title("body", title).unwrap();
            assert_eq!(
                parse_front_matter(&page).title.as_deref(),
                Some(title),
                "{page}"
            );
        }
    }
}

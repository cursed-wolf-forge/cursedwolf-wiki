use std::{borrow::Cow, ops::Range};

use percent_encoding::{AsciiSet, CONTROLS, percent_decode_str, utf8_percent_encode};
use pulldown_cmark::{Event, LinkType, Options, Parser, Tag, TagEnd};

use super::parse_front_matter;

const ESCAPED: &AsciiSet = &CONTROLS
    .add(b' ')
    .add(b'"')
    .add(b'\'')
    .add(b'<')
    .add(b'>')
    .add(b'(')
    .add(b')')
    .add(b'[')
    .add(b']')
    .add(b'\\')
    .add(b'`')
    .add(b'%')
    .add(b'#')
    .add(b'?')
    .add(b'&')
    .add(b'|')
    .add(b'*');

/// Points relative links at the same places after files moved. `folder` is
/// where the page was, `new_folder` where it is now, and `to_new` maps a
/// repository path to its new one. Only link destinations change. Returns the
/// text and how many destinations changed.
pub fn rewrite_links(
    markdown: &str,
    folder: &str,
    new_folder: &str,
    to_new: impl Fn(&str) -> String,
) -> (String, usize) {
    let mut result = String::with_capacity(markdown.len());
    let mut copied = 0;
    let mut count = 0;
    for link in find_destinations(markdown) {
        let Some(replacement) = to_replacement(&link.text, folder, new_folder, &to_new) else {
            continue;
        };
        result.push_str(&markdown[copied..link.range.start]);
        let raw = &markdown[link.range.clone()];
        match raw.contains("&amp;") {
            true => result.push_str(&replacement.replace('&', "&amp;")),
            false => result.push_str(&replacement),
        }
        copied = link.range.end;
        count += 1;
    }
    result.push_str(&markdown[copied..]);
    (result, count)
}

fn to_replacement(
    destination: &str,
    folder: &str,
    new_folder: &str,
    to_new: &impl Fn(&str) -> String,
) -> Option<String> {
    let target = resolve(folder, destination)?;
    let new_target = to_new(&target);
    if resolve(new_folder, destination).as_ref() == Some(&new_target) {
        return None;
    }
    let (path, suffix) = split_suffix(destination);
    let new_path = match path.starts_with('/') {
        true => format!("/{new_target}"),
        false => to_relative(new_folder, &new_target),
    };
    let slash = match path.ends_with('/') && !new_path.ends_with('/') {
        true => "/",
        false => "",
    };
    let new_path = utf8_percent_encode(&new_path, ESCAPED);
    Some(format!("{new_path}{slash}{suffix}"))
}

/// The repository path a destination leads to, or `None` when it leaves the
/// repository or stays on the page.
fn resolve(folder: &str, destination: &str) -> Option<String> {
    let (path, _) = split_suffix(destination);
    if path.is_empty() || path.starts_with("//") || has_scheme(path) {
        return None;
    }
    let path = percent_decode_str(path).decode_utf8().ok()?;
    let base = if path.starts_with('/') { "" } else { folder };
    let mut segments: Vec<&str> = base.split('/').filter(|s| !s.is_empty()).collect();
    for segment in path.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                segments.pop()?;
            }
            name => segments.push(name),
        }
    }
    Some(segments.join("/"))
}

fn to_relative(folder: &str, target: &str) -> String {
    let from: Vec<&str> = folder.split('/').filter(|s| !s.is_empty()).collect();
    let to: Vec<&str> = target.split('/').filter(|s| !s.is_empty()).collect();
    let shared = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
    let mut path = vec![".."; from.len() - shared];
    path.extend(&to[shared..]);
    match path.is_empty() {
        true => ".".to_owned(),
        false => path.join("/"),
    }
}

fn split_suffix(destination: &str) -> (&str, &str) {
    destination.split_at(destination.find(['#', '?']).unwrap_or(destination.len()))
}

fn has_scheme(path: &str) -> bool {
    path.split_once(':').is_some_and(|(scheme, _)| {
        scheme.starts_with(|c: char| c.is_ascii_alphabetic())
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
    })
}

struct Destination {
    range: Range<usize>,
    /// With escapes and entities resolved.
    text: String,
}

struct OpenLink {
    start: usize,
    text_end: usize,
    /// Set for `[text](destination)` only.
    destination: Option<String>,
}

fn find_destinations(markdown: &str) -> Vec<Destination> {
    let offset = parse_front_matter(markdown).body;
    let body = &markdown[offset..];
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_GFM;
    let parser = Parser::new_ext(body, options);
    let mut found: Vec<Destination> = parser
        .reference_definitions()
        .iter()
        .filter_map(|(_, definition)| {
            let label_end = find_label_end(body, definition.span.start + 1)?;
            let after = body[label_end..]
                .strip_prefix("]:")
                .map(|_| label_end + 2)?;
            find_destination(body, after, &definition.dest)
        })
        .collect();

    let mut open: Vec<OpenLink> = Vec::new();
    for (event, range) in parser.into_offset_iter() {
        match event {
            Event::Start(Tag::Link {
                link_type,
                dest_url,
                ..
            }) => open.push(OpenLink {
                start: range.start,
                text_end: range.start + 1,
                destination: (link_type == LinkType::Inline).then(|| dest_url.into_string()),
            }),
            Event::Start(Tag::Image {
                link_type,
                dest_url,
                ..
            }) => open.push(OpenLink {
                start: range.start,
                text_end: range.start + 2,
                destination: (link_type == LinkType::Inline).then(|| dest_url.into_string()),
            }),
            Event::End(TagEnd::Link | TagEnd::Image) => {
                let Some(link) = open.pop() else { continue };
                debug_assert_eq!(link.start, range.start);
                if let Some(parent) = open.last_mut() {
                    parent.text_end = parent.text_end.max(range.end);
                }
                found.extend(link.destination.and_then(|destination| {
                    let label_end = find_label_end(body, link.text_end)?;
                    let after = body[label_end..]
                        .strip_prefix("](")
                        .map(|_| label_end + 2)?;
                    find_destination(body, after, &destination)
                }));
            }
            Event::Start(Tag::HtmlBlock) | Event::InlineHtml(_) => {
                find_html_destinations(body, range.clone(), &mut found);
                if let Some(link) = open.last_mut() {
                    link.text_end = link.text_end.max(range.end);
                }
            }
            _ => {
                if let Some(link) = open.last_mut() {
                    link.text_end = link.text_end.max(range.end);
                }
            }
        }
    }
    found.sort_by_key(|link| link.range.start);
    found.dedup_by_key(|link| link.range.start);
    for link in &mut found {
        link.range = link.range.start + offset..link.range.end + offset;
    }
    found
}

fn find_label_end(text: &str, from: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut at = from;
    while at < bytes.len() {
        match bytes[at] {
            b'\\' => at += 2,
            b']' => return Some(at),
            _ => at += 1,
        }
    }
    None
}

fn find_destination(text: &str, from: usize, expected: &str) -> Option<Destination> {
    let bytes = text.as_bytes();
    let mut start = from;
    while bytes.get(start).is_some_and(u8::is_ascii_whitespace) {
        start += 1;
    }
    let angled = bytes.get(start) == Some(&b'<');
    if angled {
        start += 1;
    }
    let mut depth = 0;
    let mut end = start;
    while let Some(byte) = bytes.get(end) {
        match byte {
            b'\\' if bytes.get(end + 1).is_some_and(u8::is_ascii_punctuation) => end += 1,
            b'>' if angled => break,
            _ if angled => {}
            b'(' => depth += 1,
            b')' if depth == 0 => break,
            b')' => depth -= 1,
            byte if byte.is_ascii_whitespace() => break,
            _ => {}
        }
        end += 1;
    }
    let raw = text.get(start..end)?;
    let escaped = raw.contains(['\\', '&']);
    (escaped || raw == expected).then(|| Destination {
        range: start..end,
        text: expected.to_owned(),
    })
}

/// Finds `src` and `href` values inside the tags of raw HTML.
fn find_html_destinations(text: &str, range: Range<usize>, found: &mut Vec<Destination>) {
    let html = &text[range.clone()];
    let mut at = 0;
    while let Some(open) = html[at..].find('<').map(|offset| at + offset) {
        if html[open..].starts_with("<!--") {
            match html[open..].find("-->") {
                Some(length) => at = open + length + 3,
                None => return,
            }
            continue;
        }
        at = open + 1;
        if !html[at..].starts_with(|c: char| c.is_ascii_alphabetic()) {
            continue;
        }
        at = skip(html, at, |c| !c.is_whitespace() && c != '>' && c != '/');
        loop {
            at = skip(html, at, |c| c.is_whitespace() || c == '/');
            let name_start = at;
            at = skip(html, at, |c| !c.is_whitespace() && !"=>/".contains(c));
            let name = &html[name_start..at];
            if name.is_empty() {
                break;
            }
            let equals = skip(html, at, char::is_whitespace);
            if !html[equals..].starts_with('=') {
                continue;
            }
            let value = skip(html, equals + 1, char::is_whitespace);
            let quote = html[value..].chars().next().filter(|c| "\"'".contains(*c));
            let (start, end) = match quote {
                Some(quote) => {
                    let Some(length) = html[value + 1..].find(quote) else {
                        return;
                    };
                    (value + 1, value + 1 + length)
                }
                None => (value, skip(html, value, |c| !c.is_whitespace() && c != '>')),
            };
            at = end + usize::from(quote.is_some());
            if name.eq_ignore_ascii_case("src") || name.eq_ignore_ascii_case("href") {
                let text: Cow<str> = html[start..end].into();
                found.push(Destination {
                    range: range.start + start..range.start + end,
                    text: text.replace("&amp;", "&"),
                });
            }
        }
    }
}

fn skip(text: &str, from: usize, matches: impl Fn(char) -> bool) -> usize {
    text[from..]
        .find(|c| !matches(c))
        .map_or(text.len(), |offset| from + offset)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Moves `a/x` to `b/c/x` and rewrites a page at `folder`.
    fn rewrite(markdown: &str, folder: &str) -> (String, usize) {
        let to_new = |path: &str| match super::super::is_within(path, "a/x") {
            true => format!("b/c/x{}", &path[3..]),
            false => path.to_owned(),
        };
        rewrite_links(markdown, folder, &to_new(folder), to_new)
    }

    fn assert_rewrites(folder: &str, cases: &[(&str, &str)]) {
        for (before, after) in cases {
            assert_eq!(rewrite(before, folder).0, *after, "{before}");
        }
    }

    #[test]
    fn links_into_the_moved_page_follow_it() {
        assert_rewrites(
            "a/y",
            &[
                ("[t](../x/README.md)", "[t](../../b/c/x/README.md)"),
                ("[t](../x/README.md#h)", "[t](../../b/c/x/README.md#h)"),
                ("[t](../x/)", "[t](../../b/c/x/)"),
                ("[t](/a/x/README.md)", "[t](/b/c/x/README.md)"),
                (
                    "[t]( <../x/README.md> \"T\" )",
                    "[t]( <../../b/c/x/README.md> \"T\" )",
                ),
                (
                    "[a **b** `]` \\] c](../x/_files/a.pdf)",
                    "[a **b** `]` \\] c](../../b/c/x/_files/a.pdf)",
                ),
                (
                    "[![i](../x/_files/a.png)](../x/README.md)",
                    "[![i](../../b/c/x/_files/a.png)](../../b/c/x/README.md)",
                ),
                ("[](../x/README.md)", "[](../../b/c/x/README.md)"),
                (
                    "[t][r]\n\n[r]: ../x/README.md 'T'\n",
                    "[t][r]\n\n[r]: ../../b/c/x/README.md 'T'\n",
                ),
                (
                    "<table><tr><td class=a>\n<a title=\"a>b\" href='../x/README.md'>x</a>\n</td></tr></table>",
                    "<table><tr><td class=a>\n<a title=\"a>b\" href='../../b/c/x/README.md'>x</a>\n</td></tr></table>",
                ),
                (
                    "text <img src=../x/_files/a.png> text",
                    "text <img src=../../b/c/x/_files/a.png> text",
                ),
                (
                    "> [!NOTE]\n> [t](../x/README.md)\n",
                    "> [!NOTE]\n> [t](../../b/c/x/README.md)\n",
                ),
                (
                    "| a |\n| - |\n| [t](../x/README.md) |\n",
                    "| a |\n| - |\n| [t](../../b/c/x/README.md) |\n",
                ),
            ],
        );
    }

    #[test]
    fn the_moved_page_still_reaches_everything() {
        assert_rewrites(
            "a/x",
            &[
                ("[t](../y/README.md)", "[t](../../../a/y/README.md)"),
                ("[t](../../README.md)", "[t](../../../README.md)"),
                (
                    "[t](../y/_files/a%20b.png)",
                    "[t](../../../a/y/_files/a%20b.png)",
                ),
            ],
        );
    }

    #[test]
    fn everything_else_keeps_its_bytes() {
        let untouched = "---\ntitle: '[t](../y/README.md)'\n---\n\
            ![i](_files/a.png)  \r\n[c](child/README.md) [s](README.md)\n\n\
            `[t](../y/README.md)`\n\n```md\n[t](../y/README.md)\n<a href=\"../y/README.md\">\n```\n\n\
            \x20   [t](../y/README.md)\n\n\
            <!-- <a href=\"../y/README.md\"> -->\n\n\
            [e](https://example.com/../y) [m](mailto:a@b.c) [h](#h) [p](//cdn/x)\n\
            <https://example.com> \\[t](../y/README.md\n* odd   spacing\n";
        assert_eq!(rewrite(untouched, "a/x"), (untouched.to_owned(), 0));
    }

    #[test]
    fn mixed_text_changes_only_at_the_links() {
        let page = "é [t](../x/README.md) `[t](../x/README.md)` [u](../z/README.md)\t\n";
        assert_eq!(
            rewrite(page, "a/y"),
            (
                "é [t](../../b/c/x/README.md) `[t](../x/README.md)` [u](../z/README.md)\t\n".into(),
                1
            )
        );
    }
}

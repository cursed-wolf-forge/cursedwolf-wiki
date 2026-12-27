/// What an attachment's bytes say it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AttachmentType {
    Image {
        mime: &'static str,
        extension: &'static str,
    },
    Pdf,
    Other,
}

impl AttachmentType {
    /// How many leading bytes `detect` needs.
    pub const SAMPLE: u64 = 1024;

    pub fn detect(start: &[u8]) -> Self {
        let image = |mime, extension| Self::Image { mime, extension };
        if start.starts_with(b"\x89PNG\r\n\x1a\n") {
            return image("image/png", "png");
        }
        if start.starts_with(b"\xff\xd8\xff") {
            return image("image/jpeg", "jpg");
        }
        if start.starts_with(b"GIF87a") || start.starts_with(b"GIF89a") {
            return image("image/gif", "gif");
        }
        if start.starts_with(b"RIFF") && start.get(8..12) == Some(b"WEBP") {
            return image("image/webp", "webp");
        }
        if matches!(start.get(4..12), Some(b"ftypavif" | b"ftypavis")) {
            return image("image/avif", "avif");
        }
        if start.starts_with(b"BM") && start.get(6..10) == Some(&[0; 4]) {
            return image("image/bmp", "bmp");
        }
        if start.starts_with(b"%PDF-") {
            return Self::Pdf;
        }
        if is_svg(start) {
            return image("image/svg+xml", "svg");
        }
        Self::Other
    }

    /// The extension the bytes require, when `own` does not already fit them.
    pub fn extension(self, own: &str) -> Option<&'static str> {
        let extension = match self {
            Self::Image { extension, .. } => extension,
            Self::Pdf => "pdf",
            Self::Other => return None,
        };
        let fits = own.eq_ignore_ascii_case(extension)
            || (extension == "jpg" && own.eq_ignore_ascii_case("jpeg"));
        (!fits).then_some(extension)
    }
}

/// The root element is `svg`, after any declaration, doctype and comments.
fn is_svg(start: &[u8]) -> bool {
    let text = String::from_utf8_lossy(start);
    let mut rest = text.trim_start_matches('\u{feff}').trim_start();
    loop {
        let end = match rest {
            _ if rest.starts_with("<?") => "?>",
            _ if rest.starts_with("<!--") => "-->",
            _ if rest.starts_with("<!") => ">",
            _ => break,
        };
        let Some(at) = rest.find(end) else {
            return false;
        };
        rest = rest[at + end.len()..].trim_start();
    }
    rest.strip_prefix("<svg")
        .is_some_and(|rest| rest.starts_with(|c: char| c.is_whitespace() || c == '>'))
}

#[cfg(test)]
mod tests {
    use super::AttachmentType as Type;

    #[test]
    fn bytes_decide_not_names() {
        let extension = |bytes: &[u8]| Type::detect(bytes).extension("txt");
        assert_eq!(extension(b"\x89PNG\r\n\x1a\nxxxx"), Some("png"));
        assert_eq!(extension(b"%PDF-1.7"), Some("pdf"));
        assert_eq!(
            extension(b"<?xml version=\"1.0\"?>\n<!-- a -->\n<svg xmlns=\"x\">"),
            Some("svg")
        );
        assert_eq!(extension(b"<html><svg></svg></html>"), None);
        assert_eq!(Type::detect(b"\xff\xd8\xff\xe0").extension("JPEG"), None);
    }
}

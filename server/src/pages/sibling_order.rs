use super::PagePath;

/// What siblings sort by: numbered pages first, then by title.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SiblingKey {
    pub order: Option<i64>,
    pub title: String,
    pub path: PagePath,
}

impl SiblingKey {
    fn to_sortable(&self) -> (bool, Option<i64>, String, &PagePath) {
        (
            self.order.is_none(),
            self.order,
            self.title.to_lowercase(),
            &self.path,
        )
    }
}

impl PartialOrd for SiblingKey {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for SiblingKey {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.to_sortable().cmp(&other.to_sortable())
    }
}

/// The numbers to change so that `moved` sorts at `position` among `siblings`,
/// which are already sorted. Returns the path and new number of each page.
pub fn to_new_orders(
    siblings: &[SiblingKey],
    moved: &SiblingKey,
    position: usize,
) -> Vec<(PagePath, i64)> {
    let position = position.min(siblings.len());
    let mut wanted = siblings.to_vec();
    wanted.insert(position, moved.clone());

    let mut changes = Vec::new();
    let mut previous: Option<SiblingKey> = None;
    for (index, page) in wanted.into_iter().enumerate() {
        let follows = previous.as_ref().is_none_or(|previous| *previous < page);
        // Pages after the moved one may stay unnumbered; pages before it may not,
        // because an unnumbered page sorts after every numbered one.
        let may_be_unnumbered = index > position;
        if follows && (page.order.is_some() || may_be_unnumbered) {
            previous = Some(page);
            continue;
        }
        let number = previous
            .as_ref()
            .and_then(|previous| previous.order)
            .map_or(0, |order| order.saturating_add(1));
        changes.push((page.path.clone(), number));
        previous = Some(SiblingKey {
            order: Some(number),
            ..page
        });
    }
    changes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(name: &str, order: Option<i64>) -> SiblingKey {
        SiblingKey {
            order,
            title: name.to_owned(),
            path: PagePath::parse(name).unwrap(),
        }
    }

    fn sorted_after(
        siblings: &[SiblingKey],
        moved: SiblingKey,
        position: usize,
    ) -> (String, usize) {
        let changes = to_new_orders(siblings, &moved, position);
        let mut all = siblings.to_vec();
        all.push(moved);
        for (path, order) in &changes {
            all.iter_mut().find(|p| p.path == *path).unwrap().order = Some(*order);
        }
        all.sort();
        (
            all.iter().map(|page| page.path.as_str()).collect(),
            changes.len(),
        )
    }

    #[test]
    fn every_position_is_reachable_from_any_numbering() {
        let numberings = [
            [Some(1), Some(2), Some(3)],
            [Some(0), Some(0), Some(0)],
            [Some(10), Some(20), Some(30)],
            [Some(5), None, None],
            [None, None, None],
        ];
        for [a, b, c] in numberings {
            let siblings = [page("a", a), page("b", b), page("c", c)];
            for (position, expected) in ["xabc", "axbc", "abxc", "abcx", "abcx"].iter().enumerate()
            {
                for own in [None, Some(0), Some(2), Some(99)] {
                    let (order, _) = sorted_after(&siblings, page("x", own), position);
                    assert_eq!(order, *expected, "{siblings:?} {own:?}");
                }
            }
        }
    }

    #[test]
    fn a_gap_needs_one_change_and_a_fit_needs_none() {
        let siblings = [page("a", Some(10)), page("b", Some(20))];
        assert_eq!(
            to_new_orders(&siblings, &page("x", None), 1),
            [(PagePath::parse("x").unwrap(), 11)]
        );
        assert_eq!(to_new_orders(&siblings, &page("x", Some(15)), 1), []);
    }
}

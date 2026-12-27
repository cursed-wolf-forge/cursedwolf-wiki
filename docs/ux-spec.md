# UX spec


Priorities: **P0** = first usable version, **P1** = soon after, **P2** = later. All [J] unless tagged.

## 1 Principles

1. Reading is the default; editing is one key away.
2. Never lose typing, and never change text the user did not touch.
3. The interface always says whether work is a **draft** or **saved**.
4. Built for two people: no spaces, permissions, comments, presence or notifications.

## 2 Layout (P0)

```
┌────────────┬──────────────────────────────────────────┬───────────┐
│ Sidebar    │ Header 48px: breadcrumb      status  Edit ⋯│           │
│ 272px      ├──────────────────────────────────────────┤ On this   │
│ Search     │  Title                                    │ page      │
│ Page tree  │  Updated 3 days ago by …                  │ 224px     │
│ + New page │  Body, 720px column                       │ sticky    │
└────────────┴──────────────────────────────────────────┴───────────┘
```

| Element | Value |
|---|---|
| Sidebar | 272px; drag to resize 220–400px; collapses to 0; width and state remembered per device |
| Header | 48px, sticky, 1px bottom border, no shadow |
| Text column | max 720px, 32px side padding (16px on phones) |
| Wide content | Tables, code and images may grow to 1040px; beyond that they scroll sideways in their own box |
| Contents list | 224px, at 1280px and wider, only with 3+ headings; H2–H3 |
| Raw mode | 50/50 split, draggable 30–70%; contents list hidden |

**Breakpoints**
- `≥1280px`: three columns.
- `768–1279px`: sidebar and content; contents list moves to a header button.
- `<768px`: content only; sidebar is a drawer, 85vw wide, max 320px.

## 3 Typography and colour (P0)

- Font: system UI stack, no web fonts. Code: `ui-monospace, "Cascadia Code", Menlo, Consolas, monospace`.
- Body 16px/1.6. At 720px this may run slightly past 75 characters; check with real pages and reduce to 680px if so. Baymard recommends 50–75 characters [S-snip] https://baymard.com/blog/line-length-readability; WCAG 1.4.8 (AAA) caps at 80. [S] https://www.w3.org/WAI/WCAG22/quickref/

| Style | Size / line height / weight | Space above |
|---|---|---|
| Page title | 32 / 40 / 700 (phone 26 / 34) | – |
| H2 | 24 / 32 / 650 | 40px |
| H3 | 19 / 28 / 650 | 28px |
| H4 | 16 / 24 / 650 | 20px |
| UI text | 14 / 20 / 400–500 | – |
| Small text | 13 / 18 | – |
| Code | 14 / 22 | – |

Spacing uses multiples of 4px. Corners: 6px controls, 8px cards and dialogs.

| Token | Light | Dark |
|---|---|---|
| Background | `#FFFFFF` | `#0F1419` |
| Sidebar | `#F6F8FA` | `#161C23` |
| Text | `#1F2328` (15.8) | `#E6EDF3` (15.7) |
| Muted text | `#59636E` (6.1; 5.7 on sidebar) | `#9AA7B4` (7.6; 7.0 on sidebar) |
| Accent | `#0B62D6` (5.6; white text on it 5.6) | `#6CB0FF` (8.2; use `#0F1419` text on it) |
| Control border | `#818B98` (3.5) | `#6B7785` (4.1) |
| Danger / success / warning | `#C62828` / `#1A7F37` / `#8A5A00` (5.6 / 5.1 / 5.9) | `#FF8A80` / `#56D364` / `#E3B341` (8.1 / 9.6 / 9.5) |

Numbers are computed contrast ratios against the background. Dividers may be lighter; anything needed to identify a control may not.

**Dark mode (P0):** follows the system, with System/Light/Dark in the menu. Set before first paint to avoid a flash. Images are not dimmed; images with transparency get a white backing.

## 4 Page tree (P0)

- Rows 32px (44px on phones), 16px indent per level, visual indent stops at level 6. Long titles truncate with a tooltip.
- Chevron toggles; title navigates. They are separate targets.
- The current page is highlighted, scrolled into view, and its parents are open. Open state is remembered per device.
- Row hover or focus shows **+** (new child) and **⋯** (Rename, Move…, Copy link, Delete). On phones **⋯** is always visible.
- **New page:** opens straight in visual mode with the cursor in the title. The file is created on first Save, not before. Slug comes from the title.
- **Move… (P0):** a dialog with a searchable parent picker and position. It is needed anyway: WCAG 2.5.7 requires a non-drag alternative. [S] https://www.w3.org/TR/WCAG22/
- **Drag and drop (P1, desktop only):** 2px line for "between", filled row for "inside", opens a closed parent after 600ms, Esc cancels, 8-second Undo toast.
- Moves and renames are one commit that also rewrites relative links. Say how many pages were updated.
- **Delete:** confirm with the title and number of child pages. Say it can be restored from history only once that is built.

## 5 Read mode (P0)

- Header right: **Edit** (primary button, always visible) and **⋯** (History, Copy link, Move, Rename, Download .md, View on GitHub, Delete).
- "Updated 3 days ago by …" sits under the title and opens History.
- Headings show a copy-link icon on hover and focus.
- Task checkboxes are clickable in read mode (**P1**): each change edits one character in the source and commits after a 3-second pause.
- Alerts: 4px left bar, icon **and** a text label, five types (Note, Tip, Important, Warning, Caution). [S] https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax
- Images: click to enlarge; reserve space to avoid layout shift.

## 6 Edit mode (P0)

- Header right, in order: status text, **Visual | Markdown** segmented control, **Close**, **Save** (primary). Edit and Save share the same spot.
- The title is an editable field above the body in both modes.
- Entering edit keeps the scroll position. The last mode used is remembered per device. Pages with syntax the visual editor cannot edit safely open in Markdown, with a dismissible note saying why and "Open visual editor anyway".
- **Visual:** fixed toolbar under the header: block type, bold, italic, code, link, lists, task list, table, image, alert, more. `/` opens the slash menu.
- **Slash menu order:** Text, Heading 2, Heading 3, Bullet list, Numbered list, Task list, Table, Image, Note, Warning, Code block, Quote, Divider, then the rest. Filter as you type. No H1: the title is the H1.
- **Markdown:** CodeMirror with line wrap, highlighting, list continuation, and a preview updating 150ms after typing stops. Scroll sync by source line (**P1**).
- **Tables:** Tab/Shift+Tab move between cells; Tab in the last cell adds a row. Row and column menus are reachable by click and keyboard. New tables are 3×3 with a header.
- **Images:** paste, drop or pick. Show a local preview with progress immediately. On failure keep the image and offer Retry. Save waits for uploads and says so. Max 20 MB. Resize large photos to 2000px wide unless "Keep original" is chosen. Prompt for alt text without blocking.
- **Links:** typing in the link box searches page titles first; saved as relative `.md` paths.

## 7 Saving, drafts and conflicts (P0)

- **Drafts:** written to IndexedDB 1 second after typing stops, and on tab hide. Three seconds after typing stops the draft also goes to a draft branch on GitHub, so it survives a lost device and can be picked up on another one. Drafts never reach `main`.
- **Save:** one Git commit, then return to read mode. Ctrl/Cmd+S saves and **stays** in edit; Ctrl/Cmd+Enter saves and closes. Message defaults to "Update <title>"; optional note under a caret beside Save.
- **Close with changes:** leaves, keeps the draft, shows a toast. No "are you sure" prompt. **Discard draft** is in ⋯ and does confirm.
- **Returning to a page with a draft:** banner: "You have unsaved changes from 14:20." **Continue editing** / **Discard**. The tree shows a dot with a text label for screen readers.

| State | Text | Behaviour |
|---|---|---|
| Clean | *(none)* | Save disabled |
| Unsaved | "Draft saving…", then "Draft saved" once the server has it; "Draft kept on this device" when it does not | Save enabled |
| Saving | "Saving…" | Button busy; typing still allowed |
| Saved | "Saved" for 3s | Announced politely |
| Failed | "Couldn't save. Your draft is safe on this device." | **Retry**; stays until resolved |
| Offline | "Offline. Changes are kept on this device." | Save disabled; user presses Save after reconnecting; no silent push |
| Not on the tailnet | "Can't reach the wiki. Your draft is safe on this device." | **Retry** |
| Loading | Skeleton after 200ms | Never a blank page |
| Load failed | "Couldn't load this page." | **Retry**; cached copy if there is one |

**Conflict**
- A save sends the blob it started from, and the server merges changes that do not overlap ([architecture](architecture.md#saving)). After a merge, say "Merged with changes made 5 minutes ago", with **View**.
- If they overlap, open a comparison: theirs, yours, and an editable result in raw mode. Actions: **Save result**, **Keep mine**, **Keep theirs**, **Back to editing**. Never overwrite silently.
- On window focus, check for a newer version and show a small notice while editing.

## 8 Search and commands (P0)

- Ctrl/Cmd+K opens a palette: 640px wide, 15vh from the top, full screen on phones. Also opened from the sidebar search box and a phone header icon.
- Empty: 8 recent pages, then commands. Typing: exact title, title prefix, title words, headings, body. Each result shows title, path and one highlighted snippet.
- 120 pages fit in a client-side index, so results should appear within 50ms and work offline.
- Commands: New page, Edit, Move, History, Toggle theme, Toggle sidebar.
- No results: "No pages match 'boiler'." with **Create page "boiler"**.
- **In the editor, Ctrl/Cmd+K** makes a link when text is selected, and opens the palette otherwise. This adapts GitBook's split.

## 9 History (P1)

- Right panel, 360px (full screen on phones): date, author, message; grouped by day.
- Selecting a version shows the rendered page with changes marked; toggle to a Markdown diff. Mark changes with symbols or underline/strike, not colour alone.
- **Restore** makes a new commit, like Outline.

## 10 Other states and speed

- **Empty wiki:** "No pages yet" with **New page**.
- **Empty page:** "This page is empty" with **Start writing**. Parents with no body list their children.
- **Page not found:** search box pre-filled from the URL, plus recent pages.
- **Budgets:** page switch under 100ms from cache; read-mode JavaScript under 100 KB gzipped, excluding editors; typing never blocked by saving. Preload the editor when the pointer rests on Edit.

## 11 Phones (P0 for reading and raw; P1 for polished visual)

- Header: menu button, truncated title, search, Edit. In edit mode: Close, status, Save; the mode switch moves into ⋯. Never let these overlap the menu button.
- Toolbar docks above the keyboard (`visualViewport`), scrolls sideways, 44px targets. No drag handles; use Move up/Move down in the toolbar.
- Raw mode uses **Write | Preview** tabs instead of a split.
- Inputs at 16px or more, to stop iOS zooming.
- Default to the user's last mode; if Android tests go badly, default phones to raw.

## 12 Keyboard shortcuts (P0)

| Key | Action |
|---|---|
| Ctrl/Cmd+K | Search and commands |
| E | Edit (read mode only) |
| Ctrl/Cmd+S | Save, keep editing |
| Ctrl/Cmd+Enter | Save and close |
| Ctrl/Cmd+Shift+M | Switch Visual/Markdown |
| Ctrl/Cmd+\ | Toggle sidebar |
| Esc | Close the top menu or dialog; never leaves edit mode |
| ? | Shortcut list |

E and ? are ignored while a field has focus, and need an off switch under WCAG 2.1.4. [S] https://www.w3.org/TR/WCAG22/

## 13 Accessibility (P0, target WCAG 2.2 AA)

- **Tree:** use nested lists of links with disclosure buttons (`aria-expanded`, `aria-current="page"`), **not** `role="tree"`. W3C says the tree role is more complex than typical site navigation needs. [S] https://www.w3.org/WAI/ARIA/apg/patterns/treeview/examples/treeview-navigation/
- **Contrast:** 4.5:1 text, 3:1 large text and controls. [S] https://www.w3.org/WAI/WCAG22/quickref/
- **Targets:** at least 24×24px [S] https://www.w3.org/TR/WCAG22/; we use 32px, and 44px on touch.
- **Reflow:** works at 320px wide; data tables may scroll. [S] quickref
- **Focus:** 2px accent ring, 2px offset; never hidden behind sticky bars (`scroll-padding-top: 64px`). After navigation, focus moves to the page title.
- **Status:** save, offline and search-count messages use `role="status"`; failures use `role="alert"`. Focus does not move. [S] WCAG 4.1.3
- **Dialogs:** native `<dialog>`, focus returns to the opener. The palette is a combobox with a listbox.
- **Editor:** `ariaLabel` set. Tab indents in lists, so document a way out: Esc, then Tab. Crepe has `tabIndent: false` if this proves a problem. [S-src]
- Skip link to content. Respect `prefers-reduced-motion`; animations 150ms or less.
- Scrolling table boxes are focusable (`tabindex="0"`) and labelled.

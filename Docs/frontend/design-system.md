# Design system

How the web app looks, and the rules that keep it that way.

The values are in `frontend/packages/ui/src/styles/tokens.css`. `frontend/packages/ui/src/styles/globals.css` turns them into Tailwind classes. Components use names that say what a colour is **for** (`bg-mark`), never the colour itself (`#FFDF3D`), so one component works in light and in dark. The test `frontend/apps/web/tests/design-rules.test.ts` checks that no component uses a raw colour and that text has enough contrast.

## The idea

Cortex answers from documents and shows where an answer comes from. The design makes that visible everywhere, with three rules:

1. **Three voices.** Sans serif is Cortex speaking. Serif is a document speaking: every quoted passage, and nothing else. Monospace is the machine: ids, keys, model names, code.
2. **Two colours with a meaning.** Pen blue is what you can do, or where you are: buttons, links, the active page, the keyboard focus. Marker yellow is what a document says: the number of a source, a word that matches, a passage that proves an answer. Everything else is black, white and grey.
3. **The source stands beside the statement.** Where there is room, the text has a main column and a margin to its right, and the evidence stands in the margin next to what it proves. On a phone it stands directly below.

Nothing is decorated. A page is white paper, parted by lines and not by boxes.

## Colour

The theme follows the system. People can change it in the top bar. The choice is saved in the browser and set before the first paint, so the page does not flash.

| Class name | Light | Dark | Use |
|---|---|---|---|
| `background` | `#FFFFFF` | `#0F1217` | Page |
| `background-2` | `#F4F5F7` | `#151920` | Sidebar and quiet panels |
| `popover` | `#FFFFFF` | `#1B2029` | Menus, dialogs, toasts |
| `foreground` | `#12151C` | `#E8EBF0` | Text, and the strong line above a section |
| `muted-foreground` | `#4D5564` | `#AAB2C0` | Less important text |
| `faint` | `#626A79` | `#8790A0` | Least important text, never on yellow |
| `border` | `#DFE2E8` | `#2A303B` | Lines between rows and areas |
| `input` | `#838B9A` | `#697284` | Edge of a field |
| `primary`, `brand`, `brand-ink`, `ring` | `#1D45C4` | `#9BB1FF` | Pen blue: main action, links, focus |
| `brand-soft` | `#EBF0FD` | `#1C2336` | The active item, a selected row |
| `mark` | `#FFDF3D` | `#FFDF3D` | Marker yellow: source numbers, always with `mark-foreground` |
| `mark-soft` | `#FFF3B0` | `#3F3B1F` | Marked words in a passage (class `marker`) |
| `success` | `#17704A` | `#63C796` | Good state |
| `warning` | `#845300` | `#E5B04F` | Needs attention |
| `error` | `#B3261E` | `#F28B82` | Failed |

Small text needs a contrast of at least 4.5 to 1. `chart-1` to `chart-6` are for entity types in the graph and for series in a chart only.

Yellow is never a button, a background of a page or a decoration. Blue is never used for text that does nothing.

## Type

IBM Plex in three forms, served from our own domain.

| Class | Font | Use |
|---|---|---|
| `font-sans` | IBM Plex Sans | Everything by default, headings too |
| `font-serif` | IBM Plex Serif | Words from a document, at 1.5 to 1.6 line height |
| `font-mono` | IBM Plex Mono | Ids, keys, model names, code |

| Size | Use |
|---|---|
| 24 to 28 px, semibold | Page title (`PageHeader`) |
| 15 px, semibold | Section title (`Section`) |
| 14 px | Text and controls in the app |
| 16 px | Answers, passages, the website |
| 12 px | Dates, counts, notes. Nothing is smaller, except the number in a source mark |

Titles are in sentence case. There are no small capital labels above titles. Use `tabular` for numbers in columns.

## Shape and space

- Corners are 4 px on controls and 6 px on panels. Only avatars and status dots are round.
- Distances are multiples of 4 px.
- **Lines, not boxes.** A `Section` starts with a strong line (1 px, `foreground`) and its title below it. Rows are parted by `divider`. A `Card` is the exception, for one thing that stands apart, such as a form on an empty page.
- Only what floats has a shadow: menus, dialogs, toasts.
- No gradients, no glow, no glass.

## Parts

- **`SourceMark`**: the yellow square with the number of a source. The same number stands in the text, in the margin and in the source panel.
- **`marker`**: a class for matching words, like a pass with a marker pen.
- **Logo**: a dark lightning bolt on a yellow tile.
- **`Section`**, **`PageHeader`**: see above. Every page uses them, so that titles and distances are the same.
- **`Badge`**: a word with a light tint for a state. Not for decoration.
- **`EmptyState`**, **`ErrorState`**: a line, a title, one sentence that says what to do next, and the button for it.

## Layout

- The sidebar is 224 px wide, or 56 px when folded. On a phone it is a drawer.
- Chat, documents and the graph use the whole width. Other pages are at most 1,024 px wide and start at the left.
- Text is at most about 70 characters wide.
- The margin is 256 to 288 px wide and appears from 1,280 px on.
- No page scrolls sideways at 375 px. A wide table scrolls inside its own box.

## Motion

CSS only, no animation library. A page rises by 6 px when it opens. A drawer slides in. On the landing page the marker passes once over the passage that proves the answer. Nothing else moves by itself. When a person asked the system for less motion, all of this is off.

## Words

- Say what a thing does, in the words of the person who uses it: "Upload", "Ask", "New conversation".
- A button keeps its name through the whole flow: "Delete" leads to "Deleted".
- An error says what happened and what to do. It does not apologise.
- Claim only what the software does.

## Accessibility

- Every control shows a clear ring when it has the keyboard focus.
- Controls are at least 44 px high on a touch screen.
- Colour never carries a meaning alone: a status has a word, a source has a number.
- A button with only an icon has an `aria-label`. Drawings that only decorate are hidden from screen readers.
- Dialogs, drawers and menus keep the focus inside, close with Escape, and give the focus back.
- The first link on a page jumps to the content.
- The accessibility of the whole app has not been checked by an expert.

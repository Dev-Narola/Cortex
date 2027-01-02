# Design system

How the web app looks, and the rules that keep it that way.

| File in `frontend/packages/ui/src/styles` | What is in it |
|---|---|
| `tokens.css` | Every colour, corner, shadow and font |
| `globals.css` | Turns the tokens into Tailwind classes |
| `effects.css` | Glass, moving light, gradient cards, balls of glass, the logo |
| `motion.css` | Every movement, and the switch that stops them all |

Components use names that say what a colour is **for** (`bg-mark`), never the colour itself (`#D8F500`), so one component works in light and in dark. The test `frontend/apps/web/tests/design-rules.test.ts` checks that no component uses a raw colour and that text has enough contrast, on the moving light and on glass too.

## The idea

Cortex reads documents, answers from them, and shows the line an answer came from. Three rules make that visible everywhere:

1. **Three voices.** Sans serif is Cortex speaking. Serif is a document speaking: every quoted passage, and nothing else. Monospace is the machine: ids, keys, model names, code.
2. **Lime is the marker pen.** It marks what matters in a text: the number of a source, a word that matches, a passage that proves an answer, the line in the logo, and the small label under a big number. It is never a button.
3. **The source stands beside the statement.** Where there is room, the evidence stands to the right of what it proves. On a phone it stands directly below.

Around that, the page is calm: soft grey, with coloured light that moves slowly behind panes of glass. What you can press is near-black. Strong colour is kept for the one to three cards in view that say the most important thing.

## Logo

A "C" made of five lines. They are the lines of a document and the layers of a cortex. The lime line that comes out of the middle is the passage behind an answer.

- `Logo` is the sign with the name, `LogoMark` the sign alone. The same drawing is in `frontend/apps/web/public/favicon.svg` and `app-icon.svg`. Change all three together.
- The dark lines take the colour of the text around them. The line in the middle is always lime.
- It stands on its own, never in a tile. Only the icon of the installed app has a ground, because phones cut it to a shape.
- The lime line blinks now and then. While Cortex works, it reads line after line (`Thinking`).

## Colour

The theme follows the system. People can change it in the top bar. The choice is saved in the browser and set before the first paint, so the page does not flash.

| Class name | Light | Dark | Use |
|---|---|---|---|
| `background` | `#ECEEEC` | `#0C0F0D` | Page, below the moving light |
| `background-2` | `#F5F7F5` | `#141816` | Quiet panels: code, table heads |
| `card` | `#FDFEFD` | `#1A1F1C` | Fields, and cards that must not let light through |
| `popover` | `#FDFEFD` | `#1C211E` | Menus, dialogs, toasts |
| `glass`, `glass-strong` | white, 60% and 82% | white, 5% and 8% | Panes, and things that lie on a pane |
| `foreground` | `#14171A` | `#EDF1EE` | Text |
| `muted-foreground` | `#474D52` | `#BCC5BF` | Less important text |
| `faint` | `#545B60` | `#ADB6B0` | Least important text, never on lime |
| `border` | `#D3D9D5` | `#2B322E` | Lines between rows |
| `input` | `#78827C` | `#6F7A74` | Edge of a field |
| `primary` | `#14171A` | `#EDF1EE` | Main button, your own question, the chosen tab |
| `brand-ink`, `ring` | `#16652E`, `#1A7A37` | `#94DE9C`, `#86D98F` | Links, and the ring of the keyboard focus |
| `brand-soft` | `#DCEFD9` | `#1A3321` | A selected row |
| `mark` | `#D8F500` | `#D8F500` | The marker pen, always with `mark-foreground` |
| `mark-soft` | `#EBFA8F` | `#3F4711` | Marked words in a passage (class `marker`) |
| `success` | `#16652E` | `#7ED48A` | Good state |
| `warning` | `#7D4A00` | `#EAB04E` | Needs attention |
| `error` | `#AB2219` | `#F8A098` | Failed |

Small text needs a contrast of at least 4.5 to 1. `chart-1` to `chart-6` are for entity types in the graph and for series in a chart only.

## Glass, light and depth

| Part | What it is | Use |
|---|---|---|
| `Aurora` | Four soft lights, green, orange, blue and pink, that drift behind the page | Once per layout. Its parent needs `relative isolate` |
| `glass` (class) | A pane that lets the light through | Every `Section`, `Card`, table and list |
| `glass-float` (class) | The same with a blur | Only what floats over text: menus, the header of the website |
| `Aura` | A card of moving colour: `green`, `orange` or `rose` | The most important number or step, at most three in one view |
| `Orb` | A ball of coloured glass | Empty states, agents, the upload field |
| `GlassPages`, `DotBrain`, `Rings` | Drawings: pages with one marked line, a brain of dots, circles around a point | The website, sign-in, a new conversation, connecting a client |
| `DotNumber`, `DotMeter`, `TickScale` | A number, a share and the days of a month, drawn in dots and lines | On an `Aura`, for one number |

Rules:

- **White on an `Aura` is for big things only**: a `DotNumber`, a meter, rings. They stand on the middle of the card, which keeps its dark colour while the light moves. Titles are in `aura-ink` at the top, where the card is light. Everything small gets its own light ground.
- A blur costs the computer much more than a transparent colour. The light behind a pane is soft already, so a pane has none. Never put a blur inside a blur.
- Gradients, glows and blurs are written in `effects.css`, not in a component. The only blur a component may have is the one behind an open dialog.
- Every picture is drawn with SVG and CSS. There are no image files to load, and each one fits both themes.

## Type

Served from our own domain.

| Class | Font | Use |
|---|---|---|
| `font-sans` | Geist | Everything by default, headings too |
| `font-serif` | IBM Plex Serif | Words from a document, at 1.5 to 1.6 line height |
| `font-mono` | IBM Plex Mono | Ids, keys, model names, code |

| Size | Use |
|---|---|
| 30 to 40 px, normal weight, close letters | Page title (`PageHeader`) |
| 18 px, medium | Section title (`Section`) |
| 16 px | Answers, passages, the website |
| 14 px | Text and controls in the app |
| 12 px | Dates, counts, notes. Nothing is smaller, except the number in a source mark |

Big titles are light and small ones are heavier. Titles are in sentence case. There are no small capital labels above titles. Use `tabular` for numbers in columns.

## Shape and space

- Buttons, fields, tabs and labels are fully round. Panes have corners of 28 px (`rounded-2xl`), things that lie on a pane 20 px (`rounded-xl`).
- Distances are multiples of 4 px.
- Inside a pane, rows are parted by `divider` lines, not by more boxes.

## Parts

- **`SourceMark`**: the lime circle with the number of a source. The same number stands in the text and beside the passage.
- **`marker`**: a class for matching words, like a pass with a marker pen.
- **`Section`**, **`PageHeader`**: every page uses them, so that titles and distances are the same.
- **`Badge`**: a word for a state, or the lime label under a big number.
- **`StatusDot`**: a light in front of words that say the same. Green sends out a ring: it is live.
- **`Thinking`**: the logo reads and a light passes over the words. Always say what Cortex is doing: "Looking in your documents…".
- **`EmptyState`**, **`ErrorState`**: a title, one sentence that says what to do next, and the button for it.

## Layout

- The sidebar is 224 px wide, or 56 px when folded. On a phone it is a drawer.
- Chat and the graph fill the window and scroll inside their own pane. Other pages scroll as a whole.
- Text is at most about 70 characters wide.
- No page scrolls sideways at 375 px. A wide table or a row of filters scrolls inside its own box.

## Motion

CSS only, no animation library.

| When | What moves |
|---|---|
| Always, slowly | The light behind the page, the colour in an `Aura`, balls and sheets in a drawing, single dots of the brain |
| Cortex works | The logo reads, a light passes over the words and the placeholder lines, a cursor blinks behind the last word |
| Something opens | A page rises, a menu or dialog grows a little, a drawer slides in |
| You scroll the website | Cards come up |

- What repeats moves with `transform` and `opacity` only, which the graphics card does alone. The one exception is the line of words in `Thinking`.
- The light behind the page stands still while a dialog is open.
- When a person asked the system for less motion, all of this is off. That is one rule at the end of `motion.css`.

## Words

- Say what a thing does, in the words of the person who uses it: "Upload", "Ask", "New conversation".
- A button keeps its name through the whole flow: "Delete" leads to "Deleted".
- An error says what happened and what to do. It does not apologise.
- Claim only what the software does.

## Accessibility

- Every control shows a clear ring when it has the keyboard focus.
- Controls are at least 44 px high on a touch screen.
- Colour never carries a meaning alone: a status has a word, a source has a number.
- A button with only an icon has an `aria-label`. Drawings that only decorate are hidden from screen readers, and a number made of dots is there as text too.
- Dialogs, drawers and menus keep the focus inside, close with Escape, and give the focus back.
- The first link on a page jumps to the content.
- The accessibility of the whole app has not been checked by an expert.

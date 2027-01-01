# @cortex/ui

The shared components of the web app. Colours, type and motion are explained in the [design system](../../../Docs/frontend/design-system.md).

```tsx
import { Button, Card, Icon } from "@cortex/ui"
import "@cortex/ui/globals.css"   // once, in the root layout
```

| Folder in `src` | Components |
|---|---|
| `components/buttons` | `Button` |
| `components/cards` | `Card` and its parts |
| `components/data-display` | `Avatar`, `Badge`, `SourceMark` |
| `components/dialogs` | `Dialog` and its parts |
| `components/feedback` | `EmptyState`, `ErrorState`, `Skeleton`, `Spinner`, `Toast`, `Tooltip` |
| `components/forms` | `Input`, `Label`, `Select`, `Textarea` |
| `components/layout` | `Container`, `PageHeader`, `Section` |
| `components/navigation` | `Breadcrumb`, `Logo`, `Sidebar`, `Tabs`, `Topbar`, `UserMenu` |
| `components/overlays` | `Drawer`, `DropdownMenu` |
| `components/tables` | `Table` and its parts, `TableToolbar` |
| `typography` | `Heading`, `Text` |
| `icons` | `Icon`, from `lucide-react` |
| `styles` | Tokens, movements and global styles |

## Rules

- **Only general components.** A component for one feature belongs in `apps/web/components`.
- **No raw colours.** Use the token classes, such as `bg-background-2` and `text-muted-foreground`, so that light and dark both work.
- **Variants, not copies.** A new look is a variant in the component's `cva` list.
- **Menus, dialogs, selects, tabs and tooltips use Radix.** It handles the keyboard, the focus and screen readers.

Tests: `pnpm --filter @cortex/ui test:unit`.

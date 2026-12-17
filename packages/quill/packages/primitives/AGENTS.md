# Primitives agent reference

Read the component source and its adjacent story in [src](./src/) when choosing props or composing a primitive. This guide covers choices and constraints that are easy to miss.

## Setup

Wrap the app in `ThemeProvider`, `ToastProvider`, and `TooltipProvider` when using their features. For RTL, wrap it in `DirectionProvider`; directional pieces read it through `useDirection`.

Each workspace importing a quill package must declare that exact package in its own `package.json` dependencies. Run `pnpm install` after adding it and include the lockfile change.

## The `render` prop

Base UI uses `render`, not Radix `asChild`. Pass an element template and put children on the wrapper:

```tsx
<DialogTrigger render={<Button variant="outline" />}>Open</DialogTrigger>
```

Use a self-closing wrapper with children inside `render` only when full control of the rendered element is needed. Base UI merges handlers, accessibility attributes, and state attributes onto the target. Element-rendering primitives forward refs, so triggers can nest in either order.

## Choosing a component

- Actions use `DropdownMenu`; right-click actions use `ContextMenu`; persistent menu bars use `Menubar`. Use `Select` for a short static value list, `Combobox` for long or dynamic choices, and `Autocomplete` when the typed text itself is the value.
- To filter menu rows, wrap `DropdownMenu` or `DropdownMenuSub` in `DropdownMenuFilterProvider`, then use `DropdownMenuInput`, `DropdownMenuEmpty`, and `DropdownMenuList`. Base UI marks this API as preview.
- For a custom menu-like list in a popover, use `Item variant="menuItem"` with `ItemMenuItem`, `ItemCheckbox`, or `ItemRadio`, not styled buttons. The keyboard-active row uses `data-highlighted`; custom lists must set it themselves.
- Use `Accordion` for coordinated disclosures, `Collapsible` for one disclosure, and `Tabs` for one of several views that must remain visible. Use `CollapsibleHeader` with an `iconOnly` trigger when the row label has its own action.
- Use `Dialog` for a blocking flow, `AlertDialog` for a confirmation that must be resolved, and `Drawer` for a mobile sheet. `Credenza` from `@hoggium/quill-components` selects dialog or drawer by viewport. Use `Popover` for anchored interactive content and `Tooltip` only for nonessential, noninteractive hints.
- A toast reports a transient outcome; a `Callout` stays beside the relevant content. Use semantic `Badge` variants for status and `Chip` with `ChipClose` for removable selections.
- Use `Checkbox` for a submitted choice, `Switch` for an immediate setting, and `RadioGroup` for a few visible mutually exclusive choices. Use `Toggle` for tool state, or `ToolbarButton pressed` inside a toolbar.
- Use `Text` and `Heading` rather than hand-styled text. `Heading` size is independent of its semantic element, which can be set with `render`.
- Use `Card` for rich standalone content, `ItemGroup` for compact entity rows, and `Table` for comparable columns. A card can contain an item group. Use `Questionnaire` for a sequence of questions rather than building its navigation and validation yourself.

## Composition patterns

- Use `Field` with `FieldLabel` and `FieldDescription` or `FieldError` for forms. Use `FieldGroup` between fields. Read the field story in [src](./src/) for the control's composition.
- Pass `disabledReason` to supported controls instead of wrapping a disabled control in a tooltip. For a choice card, pass it to the wrapping `FieldLabel`, not the inner control. A `SelectTrigger` whose button is replaced through `render` needs the reason on that replacement.
- Inputs with `disabledReason` become read-only with `aria-disabled`, so they remain focusable and are still submitted. Disabled menu and select options can be skipped by keyboard navigation, so their tooltip may be hover-only.
- Use a destructive menu item or trigger for destructive actions. In an `AlertDialog` footer use an `outline` Cancel and a `destructive-outline` confirm.
- Use `loading` on a submit button during a network request. It blocks repeat activation and preserves width and focusability.
- For a table in a card, use `Card flush` and `Table fullWidth`. Match `size="sm"` on both when the card is small. Put empty content in `TableEmpty`, not a `div` directly under a table. Sticky cells need an opaque background; override `--quill-table-sticky-bg` when the table sits on a different surface.
- In a questionnaire inside a dialog, put `className="contents"` on the questionnaire root so the dialog keeps its grid, padding, and footer. Put navigation buttons directly in `DialogFooter`. Inactive questions stay mounted to preserve answers.
- Read the adjacent stories in [src](./src/) when building a menu, combobox, overlay, chat row, or other multi-part component. They show the required parts and placement.

## Spacing and layout

Use `gap`, not margins, between siblings: `gap-2` for related controls, `gap-1` for tight label pairs, and `gap-4` between sections. Use `gap-px` for packed menu lists and `ItemGroup combined` or `CardGroup` for shared borders.

Primitives own their padding and height. Do not add padding or height overrides by default. `p-0` on `DialogContent` for a full-bleed inner component, and on `Item size="xs"` in dense contexts, are exceptions. `ml-auto` is allowed for alignment. Constrain single-column forms and lists with `w-full max-w-sm`.

Use `--text-ui` for primary UI text, `--text-sm` for chat message content, and `--text-xs` for secondary text. Chat help, errors, and metadata use `--text-ui`. In component CSS use `var(--text-ui, 0.8125rem)`.

## Utilities

- `quill-shimmer` owns text color and is for text, not icons. Tune it with `--quill-shimmer-base` and `--quill-shimmer-highlight`.
- Use `quill-scroll-fade` on a scroller with a visible scrollbar instead of a mask. Match `--quill-scroll-fade-color` to its background. Put block padding on an inner wrapper, not the scroller. Firefox and reduced motion show no fade.
- `quill-fade-cycle` can rotate examples by remounting on a key and advancing on `animationend`. Reduced motion does not fire that event, so the first item stays. Use `quill-fade-cycle--settled` on the initial item.

### Inverted surface

Put `data-quill-inverted` on a container with `bg-background text-foreground` to use the opposite theme. Portaled popups remain in the page theme, and `dark:` still follows the page theme. Do not use page-theme-specific dark rules inside the inverted subtree.

## Icons

Use bare icons inside primitives. The component sets size and inherits color; explicit `size-*` overrides are for exceptional cases. For icon placement, read the `Examples/Icon rules` story in [src](./src/) when designing an action. A trailing icon and an ellipsis must not appear together. A confirm-only destructive action takes no ellipsis.

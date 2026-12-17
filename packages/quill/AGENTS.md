# Quill agent guide

Quill is Hoggium's design system. Its layers are tokens, primitives, components, and product-shaped blocks.
Read the package's `AGENTS.md` when working on that layer.

## Primitive conventions

- Wrap interactive behavior with `@base-ui/react`. Use its `render` prop, not Radix `asChild`, for composition.
- Every element-rendering primitive forwards its ref to the element. Exceptions are components with no element of their own and `Resizable*` panels, which use the library's `elementRef`.
- If `forwardRef` wraps a props type from a dependency's private module, annotate the constant with `React.ForwardRefExoticComponent<...>`. Otherwise the emitted declaration can expose an unresolvable private import. See `QuestionnaireChoice`.
- Set `data-slot` on each component root. Use CVA for variants and `cn()` for class merging. Accept `className` and export the component from its file and the package index.
- Use context at the common parent when siblings share state or anchor refs.
- Use Tailwind utilities and semantic tokens, not raw colors or CSS modules. Status tokens are pale fills; use their `-foreground` counterparts for text, icons, and strokes.
- Components own icon sizes. Size bare SVG children with a selector that excludes explicit `size-*` classes, so an intentional override still works.
- Use scoped `group/name` selectors and `data-[variant=...]` for variant-aware child styles. Use `dark:` only when token swapping is insufficient.

## Stories and commands

Stories live next to their components. Use `Meta<typeof Component>` rather than `satisfies Meta<typeof Component>` to avoid strict Base UI args issues.
Read the relevant story when adding or changing a component.
A quill source change needs an update to its package guide or a topic doc under its `src/docs/` in the same PR.

- Run Storybook: `pnpm --filter storybook dev`
- Build primitives: `pnpm --filter @hoggium/quill-primitives build`
- Build tokens: `pnpm --filter @hoggium/quill-tokens build`

Primitives ship theme mappings, not color values. The consuming app supplies `color-system.css`.

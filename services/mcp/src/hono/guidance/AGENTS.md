# MCP guidance

A guidance rule adds one short notice to a tool result when a call matches the rule. The engine in `engine.ts` evaluates rules in `rules/` after each tool call.

## Where a fact goes

A fact about a tool has one home.

| Home | Holds | Test |
| --- | --- | --- |
| Tool description | How to form the call | Can be written without arguments, result, or project. Defaults and match rules go here. |
| Tool response | What this result covers, as data | True on every call, holds no advice and names no other tool. Date range searched goes here. |
| Guidance rule | What to check next in one specific state | Needs something the handler does not have: earlier calls in session, project state from another endpoint, or caller's tool roster. |

- A guidance rule must not restate a tool description. If agents ignore a description, change the description or the tool.
- A guidance rule must not carry result data. Add the field to the response in the product API.
- A tool response must not hold advice. "0 of 140 flags matched" is data; "Try `search`" is advice.

## What a notice says

- State facts the engine observed: call arguments, result, and project state from a lookup.
- Do not tell the agent to retry and do not guess a cause.
- Name a tool only when `requiresTool` lists it (engine checks against caller's tools; a skill name there turns the rule off).
- A notice that names a skill also says what to do without it.

## Pointing at another product

A notice that points at a product the user did not ask for is a cross-sell and must clear a higher bar:

- Fires on evidence the current task needs the other product (user intent or earlier session call). Nearby-tool use alone is not evidence.
- Measurement shows the trigger often leads to the promoted product (from `$mcp_tool_call` events) before shipping.
- States what the other product does with this result. No selling ("try", pricing, praise).
- Shows once per session (`maxPerSession: 1`) and `suppressIfCalled` lists promoted-product tools.
- Ships as an experiment with holdout and guardrail; turn off when not clearly positive.

## How a rule runs

- Rules run in `rules/index.ts` order; first match takes the call.
- `flag` decides only whether text is sent. Rule without `flag` always sends. Matching calls are stamped either way with `mcp_guidance_rule` and `mcp_guidance_outcome` (`shown`, `flag_off`, `holdout`, `suppressed`, `no_consent`, or `already_shown`). `flag_off` is control group; `holdout` is experiment control.
- Rule with `oncePerUserDays` shows once per user across sessions for that many days; later would-show calls are stamped `already_shown` with no text.
- `condition` runs for every outcome, so it must not depend on the flag.
- All lookups of one evaluation in `product-state.ts` share one time budget (result waits for them). A lookup returns `undefined` when unknown; rule must stay silent then.
- `emptyResultRule` in `empty-result-rule.ts` builds a rule for a successful call with no rows. It skips later pages and, by default, projects with no events. `lib/empty-tool-result.ts` decides what counts as no rows.

## Adding a rule

1. Measure the case first from `$mcp_tool_call` events (how often, what agents do next). If agents take result as answer and move on, no rule needed.
2. Decide the home of each fact with the table above. Often the fix is description or response field, not a rule. When a description changes, include evidence in PR (first call agents make and the correction), as shares not counts.
3. Put the rule in the product file its notice points to (`rules/<product>.ts`), named `<product>-<state>-to-<target>`. New product gets new file registered in `rules/index.ts`. Write rules out; share helpers only when obvious.
4. Pick flag: empty-result rules use `emptyResultRule` (`mcp-guidance-empty-states`). Experiment-arm rules use placement area flag. Other rules get their own flag for isolated rollout/measurement. Every rule starts behind a flag (`flag_off` gives control). `flag` is optional only after rollout shows clear long-term result at 100%.
5. Add project-state lookup to `product-state.ts` when needed.
6. Test each call shape in `tests/hono/guidance-<product>.test.ts`, including shapes that must get no notice.
7. Add rule to "MCP guidance rules" dashboard in Hoggium's own project (per-product section): calls stamped/day, calls by rule, one outcome notice can change, one guardrail. Each tile compares `shown` with `flag_off`.

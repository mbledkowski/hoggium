---
name: editing-agents-md
description: >
  Decide whether a rule belongs in an AGENTS.md file, and write it so it holds.
  Use before adding, editing, or removing any instruction in `.agents/AGENTS.md`, the root
  `AGENTS.md` or a nested `AGENTS.md`, when a convention keeps getting broken and someone proposes
  documenting it, when reviewing a diff that touches one, or when a file has grown and needs a trim.
  Carries the enforcement-tag convention (`[lint: <id>]` / `[review]`), the six configuration smells
  and the size budget.
  Trigger terms: AGENTS.md, agent instructions, context file, add a rule, document this convention,
  the file is too long.
---

# Editing AGENTS.md

`AGENTS.md` is the only instruction file. No harness-specific copies, no symlinks.
The files form a hierarchy, and the harness concatenates them into context:

1. `llms.txt` - project PRD: what the repo is, why, and its structure.
2. `.agents/AGENTS.md` - static base rules, with the routing table to the topic guides.
3. `AGENTS.md` (root) - short active rules.
4. `**/AGENTS.md` - folder rules, loaded when the agent works in that subtree.

Every line in files 2 and 3 is paid for by every session. A line you add must be worth that.
Moving a section higher "so the agent sees it" is churn: position, size and file architecture showed no effect on rule compliance ([2605.10039](https://arxiv.org/abs/2605.10039)).
Reorder only when it helps a human find or cite a rule.

## 1. Does this belong in the file at all?

Stop at the first rung that fits. [`.agents/agent-automation.md`](../../agent-automation.md) states the same ladder.

| Rung | Mechanism                                                    | Use when                                                |
| ---- | ------------------------------------------------------------ | ------------------------------------------------------- |
| 1    | **Linter** - ruff, oxlint, semgrep (`.semgrep/rules/devex/`) | The violation is a code pattern a matcher can see       |
| 2    | **lint-staged / pre-commit**                                 | It needs the file list or the working tree, not the AST |
| 3    | **Skill** (`.agents/skills/`)                                | It applies to one kind of task, not every task          |
| 4    | **A rule in AGENTS.md**                                      | None of the above can carry it                          |

Rung 4 is the last resort. Put a migration playbook in the semgrep rule's `message:` field.
A rule that matters only for one task kind (a migration, a workflow) belongs in that skill.

## 2. Check the six smells ([2606.15828](https://arxiv.org/abs/2606.15828))

- **Lint leakage** - the rule restates what a linter blocks. Cut it to the reason plus the rule id.
- **Context bloat** - content that does not apply to most sessions. Move it to a doc page.
- **Skill leakage** - task-specific steps in an always-loaded file.
- **Conflicting instructions** - two rules disagree. Grep for the other statement before you add yours.
- **Init fossilization** - text nobody reviewed since it was generated. Fix stale rules near your edit.
- **Blind references** - a link with no "read this when ..." clause.

## 3. Write an invariant, not an instruction

Say what must be true: "Every tenant-data model must have `team_id`."
Be specific and imperative. Name the trigger a reader can spot in a diff.
Prose style: ASD-STE100 Simplified Technical English, active voice, one idea per sentence, American English.

## 4. Tag what enforces it

Every rule in [`.agents/architecture.md`](../../architecture.md) and [`.agents/code-style.md`](../../code-style.md) carries a tag.

- `[lint: <id>]` - a semgrep rule id, a `ruff <CODE>`, or an invariant test filename. CI is the gate.
- `[review]` - nothing catches it. A reader is the only control.

`posthog/test/repo_invariants/test_agents_md_enforcement_tags.py` fails on an untagged rule or a stale `[lint: ...]` tag.
When a tag names a command or CI job, add it to `FREE_FORM` in that test on purpose.
A rule that stays `[review]` for long is a candidate for rung 1.

## 5. Where does it go?

- **Root `AGENTS.md`**: stays tiny. Only active rules that apply to nearly every task. Do not grow it.
- **`.agents/AGENTS.md`**: budgeted. Static base rules and the routing table. A new trigger goes in the table row, never in two places.
- **Topic guides** (`.agents/<topic>.md`): load on demand through the routing table. Repo-wide rules for one kind of work go here.
- **Nested `AGENTS.md`**: budgeted. Local conventions and gotchas for one subtree. Move a directory-specific rule down, not up. Aim for 8 KB or less per file.

Never state the same rule in two files.

## 6. Before you commit

- The rule is on rung 4 because rungs 1 to 3 do not fit.
- It reads as an invariant with a visible trigger.
- It is tagged if it sits in `architecture.md` or `code-style.md`.
- No other `AGENTS.md` says something different.
- Every link says when to read it, and every link resolves:

```sh
for f in AGENTS.md .agents/AGENTS.md; do
  grep -oE '\]\(([a-zA-Z0-9_./-]+\.md[^)]*)\)' "$f" | sed 's/](//;s/)$//;s/#.*//' | sort -u \
    | while read -r l; do [ -e "$(dirname "$f")/$l" ] || [ -e "$l" ] || echo "MISSING in $f: $l"; done
done

hogli test posthog/test/repo_invariants/test_agents_md_enforcement_tags.py
```

- The files got shorter, or you can say what the added characters buy every session.

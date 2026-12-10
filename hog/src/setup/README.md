# `hog setup`

`run.ts` runs the steps in order. Each step has its own file under `steps/`, numbered in that order.
A step is either done, does its work, or stops with the next action: what you or the agent do before the next `hog setup`.
`hog setup` keeps going until a step stops, and `hog setup status` only describes the current step.

The rule for every step: an option counts as an answer as soon as it is given, and a prompt at a terminal asks only for the answers the options left out.
The install step has no option, so it ends only on a `hog setup` that started on it, which means the agent always reads its instructions first.

| File                   | Holds                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| `run.ts`               | The step order, the loop, and the summary of a connected folder                               |
| `setup-run.ts`         | `SetupRun`, what one call knows: the folder, its login, the products                          |
| `result.ts`            | The result types, which the agent reads as JSON                                               |
| `state.ts`             | The state file each folder keeps in `~/.posthog/setup/`                                       |
| `products.ts`          | The product table that `--products` picks from                                                |
| `agents-md.ts`         | The Hoggium section in `AGENTS.md` and `CLAUDE.md`                                            |
| `steps/<nn>-<step>.ts` | One step each, in the order of `STEP_IDS` in `state.ts`: `01-purpose.ts` to `10-connected.ts` |

The diagrams show who talks to whom in each step. The numbers match the files in `steps/`.

## You at a terminal

You run every command, and `hog` asks its questions as prompts.

```mermaid
sequenceDiagram
    actor You
    participant hog as hog CLI
    participant PH as Hoggium

    Note over You,PH: 1. purpose
    You->>hog: hog setup
    hog->>You: What do you want to use Hoggium for? Which products?
    You->>hog: Your answers

    Note over You,PH: 2. login
    hog->>PH: Start a device login
    hog->>You: Open the browser with a code
    You->>PH: Log in or sign up, then approve
    PH-->>hog: Token for one project

    Note over You,PH: 3. project, 4. agents-md
    hog->>PH: Record the products you picked
    hog->>hog: Write posthog.json and the Hoggium section in AGENTS.md

    Note over You,PH: 5. install
    hog->>You: Read the install skill with two hog skills read commands
    You->>hog: hog skills read posthog:instrument-integration (and its COMMANDMENTS.md)
    You->>You: Install Hoggium in the app
    You->>hog: hog setup

    Note over You,PH: 6. review
    hog->>You: Do your changes follow every install rule?
    You->>hog: Yes

    Note over You,PH: 7. verify
    hog->>PH: Any events since setup started? (for up to 30 seconds)
    PH-->>hog: The event count, or none yet

    Note over You,PH: 8. products, 9. mcp, 10. connected
    hog->>hog: Check whether your agent has Hoggium's MCP server
    hog->>hog: Write the final Hoggium section in AGENTS.md
    hog->>You: The event count, what else Hoggium can do, the skills you can add, and hog mcp add
```

## You with a coding agent

The agent runs every command. It works out what Hoggium is for from your conversation and code, you approve the login, and it tells you what else Hoggium can do at the end of its turn.

```mermaid
sequenceDiagram
    actor You
    participant Agent
    participant hog as hog CLI
    participant PH as Hoggium

    Note over You,PH: 1. purpose
    Agent->>hog: hog setup
    hog-->>Agent: run, with the product list
    Agent->>Agent: Work out what Hoggium is for from the conversation and the code
    Agent->>hog: hog setup --reason "..." --products a,b

    Note over You,PH: 2. login
    hog->>PH: Start a device login
    hog-->>Agent: wait, with the link, the code and next.message
    Agent->>You: next.message: open the link, check the code, approve. This logs in to http://localhost:8010, or to the instance of your last login
    opt You name another instance, at https://example.com
        You->>Agent: Use https://example.com
        Agent->>hog: hog setup --host https://example.com
        hog-->>Agent: wait, with a new link
    end
    loop Until approved or expired
        Agent->>hog: hog setup (waits up to 90 seconds for the approval)
    end
    You->>PH: Log in or sign up, then approve
    PH-->>hog: Token for one project

    Note over You,PH: 3. project, 4. agents-md
    hog->>PH: Record the products you picked, and turn on session recording or exception capture if picked
    hog->>hog: Write posthog.json and the Hoggium section in AGENTS.md

    Note over You,PH: 5. install
    hog-->>Agent: read, with the install skill, its rules, and the skill of each other product picked
    Agent->>hog: hog skills read posthog:instrument-integration (and its COMMANDMENTS.md, and the product skills)
    Agent->>Agent: Install Hoggium in the app, then set up the other products
    Agent->>hog: hog setup

    Note over You,PH: 6. review
    hog-->>Agent: read, to check the changes against the install rules
    Agent->>Agent: Fix any change that breaks a rule
    Agent->>hog: hog setup --reviewed

    Note over You,PH: 7. verify
    hog->>PH: Any events since setup started? (for up to 30 seconds)
    PH-->>hog: The event count, or none yet

    Note over You,PH: 8. products, 9. mcp, 10. connected
    hog->>hog: Check whether the agent has Hoggium's MCP server
    hog->>hog: Write the final Hoggium section in AGENTS.md
    hog-->>Agent: done, with the event count, the products, the skills and the MCP check
    Agent->>You: At the end of its turn, next.message: what else Hoggium can do, skills, and the MCP server when it is missing, plus a reverse proxy for a posthog-js app without one, each as something to ask the agent for
```

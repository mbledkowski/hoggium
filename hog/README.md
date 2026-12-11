# hog

`hog` is Hoggium's command line, the TypeScript successor to `posthog-cli` (in `cli/`). Both work with a
Hoggium instance over the same API, and neither has a hosted default.

`hog` is written in TypeScript and compiles to a single binary with [Bun](https://bun.sh).

## Install

Build and run it from this repository. It needs [Bun](https://bun.sh) 1.3.3 or later, and Node.js for the
workspace build it depends on.

```bash
pnpm --filter hog compile     # build dist/hog for this machine
pnpm --filter hog hog --help  # run it from source
./hog/dist/hog --help         # run the compiled binary
```

- `pnpm --filter hog unit` builds `hog-worker`, the Rust program `hog error-tracking` runs, and then runs the tests.
- `pnpm --filter hog typecheck` checks the types.
- Nothing here fetches a release or installs itself. Build the version you want from the source you want.
- Commands use `http://localhost:8010`, the local development origin, unless `--host`, `HOG_HOST`, `posthog.json` or a saved login names your instance.

### Shell completion

`hog completion <shell>` prints a script that completes commands, options and their values when you press Tab, in bash, zsh and fish.
Homebrew installs it for you. Otherwise, save it once:

```bash
echo 'eval "$(hog completion bash)"' >> ~/.bashrc                 # bash
hog completion zsh > "${fpath[1]}/_hog"                          # zsh, or eval it in ~/.zshrc after compinit
hog completion fish > ~/.config/fish/completions/hog.fish        # fish
```

The script asks hog for the suggestions on each Tab, so it stays current when hog updates.

## Commands

`hog` alone shows a person the commands most people start with, and `hog help` lists every command and option.
Agents and pipes get the full help, with the exit codes.

`hog` has no `exp` namespace.
The commands `posthog-cli` keeps under `exp` (`query`, `endpoints`, `logs`, `tasks`, `schema`) are top-level commands in `hog`.

| Command                                   | Status                                                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `hog setup`, `hog setup status`           | Takes this folder from nothing to Hoggium installed and events arriving, one step at a time. See [Setup](#setup).                           |
| `hog auth login`                          | Logs in through the browser to one project, and names it in `posthog.json`. Agents finish with `hog auth login --wait`.                     |
| `hog auth add <scope...>`                 | Adds scopes to your login, approved in the browser. Agents finish with `hog auth add --wait`.                                               |
| `hog auth status`, `hog whoami`           | Shows whether hog is logged in, whose key it is, which login it picked and why. Exits with code 1 without a working key.                    |
| `hog auth logout`                         | Removes the login commands in this folder use. `--all` removes every login.                                                                 |
| `hog auth migrate`                        | Moves the key `posthog-cli login` saved into hog's store, so you don't have to log in again.                                                |
| `hog ci setup`                            | Asks an admin to trust this repository's CI jobs, so they use their OIDC token instead of a stored key.                                     |
| `hog query run <query>`                   | Runs a HogQL query. `-` reads the query from stdin. Agents get one JSON object with the columns, the rows and `hasMore`.                    |
| `hog query run --wait <query-id>`         | Waits for a query that ran past the minute agents and pipes wait. See [Slow queries](#slow-queries).                                        |
| `hog query check <query>`                 | Checks a query without running it. Exits with code 1 when the query has errors.                                                             |
| `hog api groups`, `hog api tools [group]` | List the Hoggium MCP tools by group, with the scopes the key is missing for each.                                                           |
| `hog api search`, `info`, `schema`        | Find a tool, see what it does and the input it takes.                                                                                       |
| `hog api call <tool> [input]`             | Calls a tool with JSON input. `--dry-run` only checks the input, and destructive tools need `--confirm`.                                    |
| `hog api access`                          | Shows the key's scopes and the missing scopes that block the most tools.                                                                    |
| `hog api refresh`                         | Downloads the newest API tool catalog now. See [API tool catalog](#api-tool-catalog).                                                       |
| `hog skills list`, `read`, `add`          | List the Hoggium agent skills hog serves, read one, or add skills to this repository in the folder your agent reads. See [Skills](#skills). |
| `hog mcp add`                             | Connects Hoggium's MCP server to your agent, with OAuth and no key in the file. See [MCP server](#mcp-server).                              |
| `hog error-tracking inject [paths...]`    | Adds chunk IDs to JavaScript bundles and their sourcemaps. `hog et` is an alias for `hog error-tracking`.                                   |
| `hog error-tracking clone <from> <to>`    | Copies the chunk ID from Metro's map to the map Hermes composed, for React Native.                                                          |
| `hog error-tracking bundle [paths...]`    | Bundles Java and Kotlin source files, so PostHog can show the code around each JVM stack frame.                                             |
| `hog error-tracking upload [paths...]`    | Uploads symbols for readable stack traces: JavaScript sourcemaps, Hermes maps, ProGuard mappings, dSYMs, ELF files and JVM bundles.         |
| `hog error-tracking process [paths...]`   | Runs `inject` and `bundle`, then `upload`. Use it in CI after the build.                                                                    |
| `hog error-tracking release`              | Finds or creates the release for this build. `-o text` prints just its ID.                                                                  |
| `hog error-tracking download <id/ref>`    | Downloads a symbol set from Hoggium and unpacks it.                                                                                         |
| `hog error-tracking extract <file>`       | Unpacks a symbol set file.                                                                                                                  |
| `hog endpoints list`, `get`, `open`       | List your endpoints a page at a time, show one, or open it in Hoggium.                                                                      |
| `hog endpoints run [name]`                | Runs an endpoint, or the query in a local file with `--file`. `--var name=value` sets variables.                                            |
| `hog endpoints pull`, `diff`, `push`      | Keep endpoints as YAML files: pull them, see how they differ, and push changes. `diff` exits with code 1 on drift.                          |
| `hog schema pull`                         | Generates a typed SDK (TypeScript, Go or Python) from your event definitions, and records it in `posthog.json`.                             |
| `hog schema status`                       | Checks each generated SDK against Hoggium. Exits with code 1 when one is missing or out of date.                                            |
| `hog config check`, `hog config schema`   | Check `posthog.json` against its schema, or print the schema.                                                                               |
| `hog commands`                            | Lists every command, its arguments, options and scopes.                                                                                     |
| `hog completion <shell>`                  | Prints the Tab completion script for bash, zsh or fish. See [Shell completion](#shell-completion).                                          |

## What's left

`hog` covers the commands `posthog-cli` has, and `hog help` lists them. Either works with this instance over
the same API; `hog` is where new commands land.

## Agents, people and pipes

`hog` detects an agent from the env vars agents set for the commands they run, such as `CLAUDECODE`, `CODEX_SANDBOX`, `CURSOR_AGENT`, `GEMINI_CLI` and the generic `AI_AGENT`.
`HOG_AGENT=1` forces agent mode, and `HOG_AGENT=0` turns detection off.

| Caller                 | Default output                            | Errors                                                           |
| ---------------------- | ----------------------------------------- | ---------------------------------------------------------------- |
| A person at a terminal | Text, with color unless `NO_COLOR` is set | Text on stderr                                                   |
| An agent               | JSON                                      | One JSON object on stderr: `{"error":{"code","message","hint"}}` |
| A pipe or a script     | JSON                                      | Same as an agent                                                 |

`-o text` or `-o json` overrides the default, and `--raw` prints a command's full result as JSON.

A person at a terminal with color also sees Hoggium's colors:

- `hog --version` starts with the logo's four colors. Scripts and pipes still get the version alone.
- The spinners use them too: the colors rotate while hog waits for an approval, and a tiny bar chart moves while a query runs.
- `hog` alone and the end of `hog setup` draw the logomark, 5 lines tall. It needs a terminal with millions of colors (`COLORTERM=truecolor`), and hog asks the terminal whether its background is dark or light (OSC 11, or `COLORFGBG` when it's set). A light terminal gets the full-color logomark, a dark one a cream version. A terminal that doesn't answer gets no logo.
- `NO_COLOR` turns all of it off.

The exit code says what happened, so a script or an agent can branch without reading stderr:

| Code | Meaning                                                                                                                                                                                       |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | The command worked                                                                                                                                                                            |
| 1    | The command failed, or a check found problems: errors from `hog query check`, drift from `hog endpoints diff`, a stale SDK from `hog schema status`, or no working key from `hog auth status` |
| 2    | A usage error, such as an unknown command or a missing or invalid option. Input an agent can pass as an option counts here                                                                    |
| 3    | A person has to act before the command can go on: log in, approve in the browser, add a scope, let hog through a proxy, or answer a question only they can. The hint or the output says what  |
| 4    | The work started and is still running. The output names the `--wait` command that resumes it                                                                                                  |
| 130  | Cancelled with Ctrl-C at a prompt                                                                                                                                                             |

`hog auth login`, `hog auth add` and `hog ci setup` exit with 3 when they return a link for a person to approve, and `hog setup` does when setup waits for an answer or an approval from the person.
`--no-fail` turns 1, 3 and 4 into 0, so a build never breaks on hog. Usage errors and Ctrl-C keep their codes. `hog commands -o json` lists the codes under `exitCodes`.

## Slow queries

`hog query run` asks Hoggium to run the query in the background, then checks on it until it finishes.

- A person at a terminal, and a CI job that no agent runs, wait until the query finishes. At a terminal, the wait shows the query ID, so after Ctrl-C `hog query run --wait <query-id>` picks the query up again.
- Agents and pipes wait up to a minute. Agent shells often stop a command after about two minutes, so the minute leaves room for the rest of the call.
- A query still running after that minute returns `{ status: "running", queryId, next, hint }` and exits with code 4. `next` is `hog query run --wait <query-id>` with the query's ID.
- `hog query run --wait <query-id>` waits for that query again, and prints its results or the same answer with exit code 4. hog stores nothing between the two runs, so an agent can run several slow queries at once and resume each by its ID.
- hog prints a query ID, and takes one back with `--wait`, only when it has nothing but letters, digits, `_` and `-`, as every ID Hoggium makes does. A query can join a run that another caller named with its own ID. hog then waits until the query finishes, also for an agent, and never prints that ID, because no quoting makes a command safe in every shell.
- Hoggium keeps a query's status for a limited time. After that, `--wait` fails with `query_expired`, and the query has to run again.

## Setup

`hog setup` does the current step, keeps going through every step that needs nobody, and stops at the first one that needs the person or the agent.
`hog setup status` shows where the setup of this folder is, and changes nothing.
The setup is built for a coding agent: it works out what the project uses Hoggium for, and runs `hog setup` itself after each step.
A person at a terminal gets prompts for any answer the options leave out.
Agents get JSON: `{ step, status, code, next: { kind, command, read, instructions }, done, context }`, where `next.kind` is `run`, `read`, `wait` or `done`. The outcome comes before `context`, so an agent that sees only the start of the output still knows where setup stands. `context.skills` lists skill names only, as `hog skills list` does, and `hog skills search` describes them.
[src/setup/README.md](src/setup/README.md) draws the steps for a person alone and for a person with an agent.

| Step        | `hog setup`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Done when                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| `purpose`   | The agent works out what the project uses Hoggium for from the conversation and the code, without asking, and passes it as `--reason` and the matching product ids as `--products a,b`. Without `--host`, setup uses the host of the latest hog login, or this machine (`http://localhost:8010`).                                                                                                                                                                                                                                                                                                                                                                              | The answers are stored                       |
| `login`     | Starts a browser login to the chosen host, where new users can sign up, and returns `next.message` for the agent to send the person. The agent runs `hog setup` again without waiting for a reply, which waits up to 90 seconds (`next.waitSeconds`) for the approval and returns the same link while it is pending. `next.maxRunSeconds` is how long to give a run so it can save an approved login, and `next.maxRuns` how many runs in a row the agent makes before it hands the turn back. Pass `--host` to point the login at another instance before it is approved.                                                                                                     | A login for this folder's host and project   |
| `project`   | Names the project in `posthog.json`, tells Hoggium which products were picked, and turns on session recording or exception capture when those were picked. A failure there only warns.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Always, once it ran                          |
| `agents-md` | Adds a note to `AGENTS.md`, and to `CLAUDE.md` when it doesn't import `AGENTS.md`, so a later session continues the setup.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Always, once it ran                          |
| `install`   | Returns the project token and host, and the `hog skills read` commands for the install skill, its rules and the skill of each other product picked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Both files were read, and setup ran after it |
| `review`    | Asks the agent to check its changes against the rules. `--reviewed` counts only on a run that starts at this step, so passing it with the install doesn't skip the check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `--reviewed`, or yes at the terminal         |
| `verify`    | Waits up to 30 seconds for events Hoggium received since the setup started, and goes on without them. `context.events.status` is `found` or `none` when a count got an answer, and `failed`, with an `error`, when every count failed for a reason that can pass, such as a timeout. `hog setup status` at this step doesn't count, and gives `not_checked`.                                                                                                                                                                                                                                                                                                                   | Always, once it ran                          |
| `sources`   | Looks in the folder's manifests, `.env*` key names (never their values) and templates for tools whose data PostHog can import, such as Stripe or Supabase, using the tool catalog PostHog serves at `/api/wizard/tool_catalog/`. Puts `{ kind, label, mode, signal, url }` for each in `context.sources`, where `url` opens the source's connect page, and the page that lists them all in `context.sourcesIndexUrl`. PostHog builds both links. When it can't, as an older self-hosted PostHog, `url` opens the new-source page. A catalog that can't load only warns. A self-hosted PostHog's catalog comes only from that instance, and without one the step finds nothing. | Never stops                                  |
| `products`  | Lists the other products and the command that starts each, and the Hoggium skills that could help later, which `hog skills add <skill...>` adds.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `--products-ack`, or shown at the terminal   |
| `mcp`       | Checks whether the agent running setup has Hoggium's MCP server, and puts `{ agent, configured, command }` in `context.mcp`. Changes nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Never stops                                  |
| `connected` | Rewrites the note in `AGENTS.md` with the commands for later Hoggium work. An agent gets the wrap-up to send the person as `next.message`, in plain words, with a link for each data source in `context.sources`, and the commands behind each offer in `context`. From then on `hog setup` shows a summary.                                                                                                                                                                                                                                                                                                                                                                   | Always                                       |

The setup belongs to the folder of the closest `posthog.json`, or to the working folder when there is none, so each app in a monorepo has its own.
The answers, the start time, the skill files `hog skills read` served in that folder and the finished steps live in `~/.posthog/setup/`, one file per folder. Everything else is checked on each run.
Without that file, as in a fresh clone, the setup starts at the first step it can't prove done, and a clone whose `AGENTS.md` has the final note counts as set up.
The note sits between `<!-- posthog:setup:start -->` and `<!-- posthog:setup:end -->`, and nothing outside the markers changes.

## API tool catalog

`hog api` runs the tools the MCP server offers, and calls the instance API directly with your login.
Each instance serves those tools as data at `/api/cli/catalog.json`, built from the code it runs, so new tools reach hog without a new build.

- hog downloads the catalog from the host it sends API calls to.
- hog downloads it when a `hog api` command runs and the saved copy is more than a day old. `hog api refresh` downloads it at once.
- The copy lives in `api-catalog.json` in hog's folder, one per host. When a download fails, hog keeps that copy, and without one it runs the tools built into it. Either way it waits an hour before it tries again.
- A host that answers 404, such as an older instance, gets the tools built into hog.
- Each tool in the catalog is a request plan: method, path, where each parameter goes, and how the response is trimmed. hog runs no code from it. Tools that need code, such as response redaction, name a module built into hog and its version, and a plan that names one hog lacks, or another version of it, uses the built-in tool.
- hog drops any tool whose plan has a field, a parameter place or a step it doesn't know, and keeps its built-in version of that tool. `hog api refresh` lists them, and so does `--debug` on any `hog api` command.
- A catalog in a format this hog can't read, or one that needs a newer hog, is ignored whole.
- `HOG_API_CATALOG=bundled` keeps the built-in tools, for a run that must not change between days.
- With `--skip-ssl-verification` or `NODE_TLS_REJECT_UNAUTHORIZED` set to `0`, hog neither downloads a catalog nor uses the saved one, because anyone on the network could have answered.
- A host on plain http gets the built-in tools for the same reason. An instance on this computer, such as `http://localhost:8010`, is the exception.
- A call that Hoggium refuses for an unknown or invalid field, or that reaches a missing endpoint, says the tool definitions may be out of date, and how to get newer ones.

To work on the catalog locally, run hog against your dev stack with `--host http://localhost:8010`. `bin/start-backend` builds the catalog of your checkout when the backend starts, and `pnpm --filter=@hoggium/mcp run build:cli:catalog` builds it again after you change a tool.

## Skills

Hoggium's agent skills are the step-by-step guides agents follow for Hoggium tasks. `hog skills` alone shows the commands, and none of them needs a login.

```bash
hog skills list                                   # every skill hog serves
hog skills search session replay                  # find skills by keywords
hog skills read instrument-integration            # read a skill and list its files
hog skills read instrument-integration --file references/COMMANDMENTS.md
hog skills read instrument-integration --file references/django.md --lines 1:40
hog skills add instrument-integration             # copy it into this repository
```

Each `hog skills read` reads one skill, or one file in it with `--file`. A file too large to show whole comes back as an outline of its headings with line numbers, to read in parts with `--lines`. A skill name works with or without its `posthog:` prefix, and commands in the skill text name the hog commands.
hog downloads the latest Hoggium product skills and the latest context-mill release, the same assets the MCP server serves, every time it runs.
hog serves a product skill or a context-mill skill whose header sets `metadata.audience` to `customer`. It leaves out the rest, such as `scout` and `internal` skills.
hog reads each header from the bundle it downloads, so a newly published skill shows up without a hog upgrade.
hog can't evaluate feature flags, so it leaves out skills that need one, and skills limited to one consumer.
It saves them in `~/.posthog/skills/` (`HOG_HOME` moves the folder), and serves that copy only when a download fails, saying when the copy was saved. Project skills are only available through the MCP server.

`hog skills add <skill...>` copies skills into the repository, so later agent sessions find them without hog.

- The list splits the skills into two kinds: skills for using Hoggium, such as analyzing a funnel, from the Hoggium product skills, and skills for adding Hoggium to code, such as an SDK for one framework, from context-mill.
- Agents get the names only, grouped by kind, as `{ learning: [...], implementation: [...] }`. `hog skills search` returns descriptions.
- The output starts with the result, then the folders written, then any notes.
- They go in the closest git repository, or in the working folder outside of one. The output names which.
- Claude Code reads `.claude/skills/<id>/` and Augment reads `.augment/skills/<id>/`. Every other agent reads `.agents/skills/<id>/`, as in the agent table of [`npx skills add`](https://skills.sh).
- The folder follows the agent running the command. `--agent <name>` overrides it and can repeat. With no agent, the skills go in `.agents/skills/`.
- A skill that is already installed stays as it is, unless you pass `--force`.
- Agents get `{ root, rootKind, agentSource, skills: [{ name, agent, path, status }], assets }`, where `status` is `installed` or `already_installed`.

## MCP server

`hog mcp add` adds Hoggium's MCP server to your agent's settings, in the same file and format as the Wizard, so either tool sees what the other added.

| Agent          | `--agent`        | File                                                                                                             |
| -------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| Claude Code    | `claude-code`    | `.mcp.json` in the closest git repository, or in the working folder outside one                                  |
| Cursor         | `cursor`         | `~/.cursor/mcp.json`                                                                                             |
| Codex          | `codex`          | `~/.codex/config.toml`                                                                                           |
| VS Code        | `vscode`         | `mcp.json` in VS Code's user folder                                                                              |
| Zed            | `zed`            | `~/.config/zed/settings.json`, or under `XDG_CONFIG_HOME` on Linux                                               |
| opencode       | `opencode`       | `opencode.jsonc` or `opencode.json` in `OPENCODE_CONFIG_DIR`, `XDG_CONFIG_HOME/opencode` or `~/.config/opencode` |
| Claude Desktop | `claude-desktop` | `claude_desktop_config.json` in Claude's app data folder, on macOS and Windows                                   |

- The entry is your instance's MCP URL, `<host>/mcp`, and never a key. The agent logs in to the instance with OAuth the first time it connects.
- `--host`, `HOG_HOST`, `posthog.json` or your latest login decides which instance, and `http://localhost:8010` is the default.
- Before it writes anything, the command checks that the instance serves its MCP server, so it stops with `mcp_not_served` on a Hobby deployment, which has no MCP server.
- The agent running hog gets the server. `--agent <name>` overrides it and can repeat.
- Other servers and comments in the file are kept. An agent that already has a `posthog` entry for this instance's MCP server keeps it, unless you pass `--force`. For Claude Code, such an entry `claude mcp add` put in `~/.claude.json` counts too. `hog mcp add` replaces an entry for PostHog Cloud's MCP server without `--force`.
- A `posthog` entry that connects to another server stops the command with `mcp_foreign_server`, and hog writes nothing. `--force` replaces it.
- Agents get `{ added: [{ agent, path, status }] }`, where `status` is `added`, `replaced` or `already_added`.

## Global options

Every option below works on any command, and each has an environment variable.
A flag beats the environment variable, which beats `posthog.json`.

| Option                    | Environment                 | `posthog.json`  | What it does                                                                                                                       |
| ------------------------- | --------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `--host <url>`            | `HOG_HOST`                  | `host`          | The instance host to use instead of the one in your credentials                                                                    |
|                           | `HOG_PROJECT_ID`            | `projectId`     | The project to work in. It picks the stored login, and the project a personal API key or a CI job's token works in                 |
| `--dotenv-file <path>`    | `HOG_DOTENV_FILE`           |                 | Read credentials from this file when the environment has none                                                                      |
| `-o, --output <format>`   | `HOG_OUTPUT`                |                 | `text` or `json`                                                                                                                   |
| `--raw`                   | `HOG_RAW`                   |                 | Print a command's full result as JSON                                                                                              |
| `--debug`                 | `HOG_DEBUG`                 |                 | Print each HTTP request, its status and duration to stderr                                                                         |
| `--no-fail`               | `HOG_NO_FAIL`               | `cli.noFail`    | Exit with code 0 instead of 1, 3 or 4, such as when `diff` finds drift or nobody is logged in. Usage errors still exit with code 2 |
| `--skip-ssl-verification` | `HOG_SKIP_SSL_VERIFICATION` |                 | Accept any TLS certificate, for a self-signed instance                                                                             |
| `--rate-limit <requests>` | `HOG_RATE_LIMIT`            | `cli.rateLimit` | The most requests per minute. No limit by default                                                                                  |
|                           | `HOG_DRY_RUN`               |                 | Turns on `--dry-run` for every command that has one, and fails the commands that write without one                                 |

`--host` and `HOG_HOST` override the host of every credential source. `host` in `posthog.json` never sends your credentials elsewhere: `hog auth login` uses it, and other commands stop when your credentials are for another host.
Commands that only read run as usual in a dry run, and `auth login` and `auth logout` fail.
hog reads only the `HOG_` names. posthog-cli's `POSTHOG_CLI_` variables, `POSTHOG_HOME` and `POSTHOG_RELEASE_MODE` don't count.

## posthog.json

Project settings live in `posthog.json`, which hog looks for from the current folder up to the git root. The closest one wins.
It never holds API keys, so it can hold the `host` and `projectId` hog uses in CI.
`host` and `projectId` also pick which of your stored logins a command uses, so each app in a monorepo can work in its own project:

```text
repo/
├── apps/web/posthog.json   { "host": "http://localhost:8010", "projectId": 1 }
└── apps/api/posthog.json   { "host": "http://localhost:8010", "projectId": 2 }
```

Run `hog auth login` in `apps/web` and pick project 1, then in `apps/api` and pick project 2. Commands in each folder then use that folder's login. See [Logins and projects](#logins-and-projects).
When the file isn't valid, every command stops with `invalid_config` except `hog config check`, which lists the problems.
Point `$schema` at the published schema to get validation in your editor:

```json
{
  "$schema": "https://raw.githubusercontent.com/PostHog/posthog/master/hog/posthog.schema.json",
  "errorTracking": {
    "release": { "name": "my-app" },
    "sources": [{ "path": "app/build/outputs/mapping/release", "mapId": "<map id>" }]
  }
}
```

`errorTracking.releaseMode` sets the default for `--release-mode`. `HOG_RELEASE_MODE` overrides it.
`endpoints.dir` names the folder of endpoint files, so `hog endpoints pull`, `diff` and `push` work without a path. It must be inside the project.
`hog schema pull` keeps its entries under `languages` in the snake case posthog-cli uses, so either CLI can regenerate an SDK the other set up. It writes to an `output_path` only inside the project, and refuses a path inside the repository that links out of it. `--file` can name a path outside the repository.
A `typescript` entry with `"sdk": "none"` holds event types only, with no posthog-js import, for posthog-react-native or any other SDK. `--sdk` sets it, and later pulls keep it.
A `golang` entry with `"sdk": "posthog-go"` or `"posthog-go-v2"` pins the posthog-go version, and `--sdk` sets it. Without it, hog follows the nearest `go.mod`, and at a terminal asks when that does not decide. Older hog versions reject a `golang` entry with `sdk`. posthog-cli always writes 1.x.
posthog-cli rewrites `posthog.json` with only `languages` when it pulls, so it drops the other settings. Restore them from version control after running it.

`posthog.schema.json` is generated from `src/core/config.ts` with `pnpm --filter hog schema`.

## Error tracking

`hog error-tracking` finds the artifacts in each path and detects their type from the files:

- a `.js`, `.mjs` or `.cjs` file is a JavaScript bundle when its sourcemap exists, through its `sourceMappingURL` comment or a `.map` file next to it
- a `.bundle` or `.jsbundle` file is a React Native bundle when its sourcemap exists
- a `.map` file is a Hermes map when it has `x_hermes_function_offsets`, which only the Hermes compiler writes
- a `.txt` file is a ProGuard or R8 mapping when its content parses as one
- a `.dSYM` folder is an Apple debug symbol bundle, and hog uploads each architecture in it separately
- any other file is an ELF or Mach-O binary when its first bytes say so. hog uploads it when it has debug info and a build ID or UUID, and lists why it skipped the others
- a `.jvmbundle` file is a JVM source bundle that `hog error-tracking bundle` wrote

Without paths, the commands read `errorTracking.sources` from `posthog.json`, where `ignore` globs skip files. Each folder there must be inside the project. Pass a folder outside it on the command line.
`upload` and `process` take `-` to read the paths from stdin, one per line, so a build tool can pass every file it wrote.
When you pass JavaScript file paths, hog skips a readable bundle if it has neither a sourcemap reference nor an adjacent `.map` file.
An unreadable bundle or an unresolved sourcemap reference fails the command. An upload also fails if none of the paths contain an artifact to upload.
`--kind` skips detection.
hog skips a bundle whose sourcemap is outside the selected paths and never opens that map, so it never reads, rewrites, uploads or deletes a file elsewhere.

JavaScript releases work in two modes, as in posthog-cli:

- `event`, the default, puts the release in the snippet hog adds to each bundle, so every event carries it. Chunk IDs come from the bundle content, so the same build gets the same IDs.
- `symbol-set` puts the release in the sourcemap, and gives a bundle a new random chunk ID when its release changes.

Release names and versions default to Git or supported CI metadata when omitted. Without that metadata, incomplete coordinates do not stop a build: `hog error-tracking release` returns `null`, and JavaScript and Hermes symbols can upload without a release. Symbol-set uploads warn when they cannot associate the symbols with a release. Pass both `--release-name` and `--release-version` to associate them in a Git-free build. Git read failures needed to complete the coordinates and release API failures still stop the command.

Java and Kotlin source files upload as one bundle, so Hoggium can show the code around each JVM stack frame.
hog never detects a source folder, so it uploads source code only from a folder of the `jvm` kind: pass `--kind jvm`, or set `"kind": "jvm"` on the source in `posthog.json`.

- `bundle` keys each file by the package it declares, because Kotlin allows a folder that doesn't match the package. It skips hidden folders, `node_modules`, test source sets such as `src/test` and `src/jvmTest`, and `build`, `target` and `out` folders next to a build file or `src` folder. Two different files with the same package and file name are left out with a warning, because a stack frame can't tell them apart.
- The bundle ID comes from the files alone, so the same sources give the same ID in every build, checkout folder and release, and an unchanged bundle uploads nothing. The bundle uploads without a release.
- `--mapping <file>` puts the ProGuard or R8 mapping of an obfuscated build into the bundle, so Hoggium deobfuscates each frame before it shows its code. The mapping goes into the bundle ID, so write `posthog-meta.properties` into the jar after ProGuard. A file that is not a mapping, or a mapping larger than the 512 MB Hoggium reads, fails the command.
- `--meta-out <folder>` writes `posthog-meta.properties` after a successful upload, with the bundle ID as `io.posthog.proguard.mapid` and the release ID as `io.posthog.release.id`. Package it on the classpath, and the Hoggium server SDK sends both with each exception. hog removes the file from an earlier run first, so a failed upload never leaves an old ID behind. A dry run leaves the file as it is.

```bash
hog error-tracking bundle src/main/java src/main/kotlin --output-dir build/posthog
hog error-tracking upload build/posthog --meta-out build/generated/posthog
# or both in one step
hog error-tracking process src/main/java src/main/kotlin --kind jvm --meta-out build/generated/posthog
# an obfuscated build, after ProGuard
hog error-tracking process src/main/java --kind jvm --mapping build/proguard/mapping.txt --meta-out build/posthog
```

React Native with Hermes takes three steps, because the Hermes build runs between them:

```bash
hog error-tracking inject android/app/build/generated/assets         # before the Hermes build
hog error-tracking clone index.android.bundle.map index.android.bundle.hbc.composed.map
hog error-tracking upload android/app/build/generated/sourcemaps     # the composed maps
```

`inject`, `clone`, `upload` and `process` hand their file work to `hog-worker`, a program that ships next to `hog` in every install.
hog starts only the `hog-worker` in its own folder, and the two must come from the same release.
A hog that can't use its worker stops before it changes a file:

- `worker_missing`: no `hog-worker` sits next to `hog`, for example in an image that copied only the `hog` binary. Copy both files next to each other, or reinstall hog and hog-worker from the same build.
- `worker_mismatch`: the `hog-worker` next to `hog` comes from another release, or is another program. Reinstall hog and hog-worker from the same build.

hog uploads the same bytes and content hashes as posthog-cli, so either CLI can re-upload what the other uploaded. A few things differ on purpose:

- `posthog-cli sourcemap`, `hermes`, `proguard`, `dsym` and `symbol-sets upload` are `hog error-tracking`, with paths as arguments instead of `--directory` and `--path`
- hog reads dSYM bundles itself, so it needs neither Xcode's `dwarfdump` nor `lipo`, and uploads dSYMs from Linux too
- `--include-source` reads a binary's DWARF itself, with the same rules as posthog-cli, to bundle the source files it names. Where posthog-cli crashes on a malformed binary, hog uploads it without sources
- `--source-root <folder>` with `--include-source` bundles only the source files inside that folder, as in posthog-cli. For Flutter `.symbols` files, pass your app's `lib` folder to leave out the Flutter SDK's sources.
- native releases come from the flags, `posthog.json` or git, as in `posthog-cli symbol-sets upload`. hog doesn't read the release from the dSYM's `Info.plist`, as `posthog-cli dsym upload` does
- `upload` sends only Hermes maps it detects. posthog-cli treats every JSON file in the folder as a map, and fails when it finds Metro's map there
- hog walks folders in sorted order and skips `node_modules`, `.git` and symlinks, so two machines visit the same files in the same order
- `--dry-run` shows the plan and the content hashes without writing files or contacting Hoggium. posthog-cli's `--dry-run` skips the whole command.

## Credentials

`hog` reads credentials from these sources, in order:

1. `HOG_PERSONAL_API_KEY` in the environment, with the project ID in `posthog.json` as `projectId` or in `HOG_PROJECT_ID`, plus an optional `HOG_HOST`. The key is a personal API key: it acts as you, with your access. Never put it in `posthog.json`.
2. The same variables in the file `--dotenv-file` or `HOG_DOTENV_FILE` names. A missing file prints a warning and hog moves on to the next source.
3. In a CI job of a supported provider, with the project ID in `posthog.json` or `HOG_PROJECT_ID`, the job's OIDC token. See [CI without a stored key](#ci-without-a-stored-key).
4. What `hog auth login` stored, one login per host and project: a short-lived OAuth token for that project, or a personal API key you pasted. It lives in the system keychain (Keychain on macOS, Credential Manager on Windows, Secret Service on Linux), or `credentials.json` in hog's folder when hog can't use the keychain, such as over SSH or in a container. Only you can read that file.

hog doesn't read `~/.posthog/credentials.json`, the file `posthog-cli login` writes (`HOG_HOME` moves the folder). Run `hog auth migrate` once to move its key into hog's store.

`--host` and `HOG_HOST` override the host from any of these.
A `host` in `posthog.json` never sends a key to a host it wasn't made for.

### Logins and projects

An OAuth token works in the one project you picked when you approved it, so hog keeps one login per host and project.
A command picks a login from the closest `posthog.json`:

| What names the host and project                       | Login hog uses                                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| The closest `posthog.json` has `host` and `projectId` | The login for that host and project                                                          |
| `--host`, `HOG_HOST` or `HOG_PROJECT_ID` is set       | They replace the values in `posthog.json`, then hog uses the login for that host and project |
| Nothing names a project                               | Your latest login to the host that is named, or else to the host you last logged in to       |
| A project is named, and hog has no login for it       | None. The command stops with `project_mismatch`, and `hog auth login` adds the login         |

`posthog.json` with a `projectId` and no `host` means that project on the host you last logged in to. When `--host` or `HOG_HOST` names another host than `posthog.json`, its `projectId` doesn't count, because a project ID belongs to one host.
`hog auth status` names the `posthog.json` it found, the login it picked and why.
A personal API key in `HOG_PERSONAL_API_KEY` and a CI job's token don't use stored logins: they take the project from `HOG_PROJECT_ID` or `posthog.json`.

hog's folder is `~/Library/Application Support/hog` on macOS, `$XDG_CONFIG_HOME/hog` or `~/.config/hog` on Linux, and `%LOCALAPPDATA%\hog` on Windows.

### CI without a stored key

A CI job can trade the OIDC token its provider issues for a Hoggium token, so no key is stored in the CI provider.
hog supports GitHub Actions, GitLab.com and Depot CI.
An organization admin trusts the repository once, and each run of the job then gets a token that lives a few minutes.

1. In the repository, logged in with `hog auth login`, run `hog ci setup --scope error_tracking:write`, listing every scope the job needs, separated by commas, like `--scope error_tracking:write,query:read`. hog asks which runs may get a token, such as pushes to a branch or deploys to an environment, with the presets and explanations Hoggium offers for the provider. Pass them as options instead, like `--preset branch_push=main`. An agent gets the list of presets it still needs, with the same explanations.
2. hog finds the CI provider and the repository from the origin remote, and asks Hoggium to trust it in your project. When the repository has config for more than one provider, such as `.github/workflows` next to `.depot/workflows`, pass `--provider depot_ci` or `--provider github_actions`. Hoggium looks up the repository's ID, so a deleted and re-created repository with the same name doesn't match.
3. An organization admin approves the request in the browser. When you are one, hog opens the page and waits. Otherwise it names the admins and prints the link to send them. `hog ci setup --wait` checks on the request later.
4. Add the `host` and `projectId` hog prints to `posthog.json`, and the snippet it prints to the job, which gives the job an OIDC token. Setting `HOG_HOST` and `HOG_PROJECT_ID` in the job works too, and a self-hosted Hoggium needs `HOG_HOST`.

In the job:

- hog asks the provider for a token whose audience is the Hoggium host, and exchanges it for a token that works in the project with the scopes the admin allowed.
- Put the project ID and the host in `posthog.json` as `projectId` and `host`, which is simpler than setting `HOG_PROJECT_ID` and `HOG_HOST` in every job. The environment variables win when both are set.
- `HOG_HOST` or `--host` names the instance a job sends its token to. Without either, the job uses the `host` in `posthog.json`, and without that, `http://localhost:8010`.
- The token lives a few minutes. hog keeps it in memory for the run, never on disk, and exchanges again before it expires.
- `HOG_PERSONAL_API_KEY` still wins when it is set.

### Logging in and out

- At a terminal, `hog auth login` opens the browser at your instance and waits for you to approve. Pass `--host` or set `HOG_HOST` when the instance isn't the one in `posthog.json`, your latest login or `http://localhost:8010`.
- On the approval page you check the code, pick a project and see what hog will be able to do. The token only works in that project, and it renews automatically.
- Each project keeps its own login, and logging in to another project keeps the others. `hog auth login` writes the host and project to `posthog.json` in the current folder, or to the closest one above it, and says which file it changed.
- `hog auth login --read-only` asks only for read access. To change something later, run `hog auth add` with the write scopes you need.
- `hog auth add insight:write dashboard:write` adds scopes to your login. hog asks for the scopes you already have plus the new ones, and the approval page keeps the new ones ticked. In the same project, commands that are still running keep working with the new token. Agents finish with `hog auth add --wait`.
- When Hoggium refuses a request because your login lacks a scope, hog asks at a terminal whether to add it with `hog auth add`, then sends the request again. Agents get the error `step_up_required` with the `hog auth add` command to run. A personal API key gets the scopes to add to the key in Hoggium.
- `hog error-tracking upload`, `hog error-tracking process`, `hog endpoints push` and `hog api call` check your scopes before they change anything, so they don't stop halfway.
- An agent or a script cannot answer prompts, so `hog auth login` for an agent returns at once with a link and a code for a person to approve. `hog auth login --wait` then saves the token. Running `hog auth login` again before the code expires returns the same link.
- Each login checks that hog can use the keychain, and records where it stored the token in `settings.json` in hog's folder, so other commands don't check again. The keychain, or the credentials file, keeps only the secrets. The rest of the login, such as the project and the scopes, is in `settings.json`. When the keychain shows a dialog, choose "Always Allow".
- An instance that can't fetch hog's OAuth client metadata has to take a personal API key instead, as the environment variables above describe.
- In CI, skip login. Use the job's OIDC token (below), or set the environment variables above.
- `hog auth status` checks the credentials against Hoggium, and names where they come from, their scopes and when the token expires. `hog auth logout` revokes the login commands in this folder use, the one `hog auth status` shows, and removes it from this machine. `hog auth logout --all` does the same for every login hog stored. Both warn when an environment variable still holds a key.

## Develop

Each command is one file under `src/commands/`, and declares what people and agents see separately.
[AGENTS.md](AGENTS.md) has the layout and the steps to add a command.

Install [Bun](https://bun.sh) 1.3.3 or later, then from the repo root:

```bash
pnpm --filter hog hog --help  # run hog from source
pnpm --filter hog build:worker # build hog-worker, which `hog error-tracking` runs
pnpm --filter hog unit        # build hog-worker, then run the tests
pnpm --filter hog typecheck   # check types
pnpm --filter hog compile     # build dist/hog for this machine
```

`hog error-tracking` hands its file work to hog-worker, the Rust program in `worker/`, so those commands and their tests need a Rust toolchain. A run from source starts the worker that `build:worker` leaves in `worker/target/release/`. A compiled hog starts the `hog-worker` next to its own binary, and never looks for one anywhere else.

A build from `pnpm compile` or a run from source reports the version in `package.json` without a build date, and never checks for updates.

hog reads credentials only from the sources above. Runs from source keep their keychain items under their own name, so they never read or replace an installed hog's login. Bun would otherwise load a `.env` or `bunfig.toml` from the working folder, so the scripts turn that off. Older Bun versions ignore those flags, hence the minimum version.

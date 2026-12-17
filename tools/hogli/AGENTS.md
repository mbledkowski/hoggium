# hogli — framework boundary and conventions

`tools/hogli/` is the generic developer-CLI framework published on PyPI as `hogli`. It is not Hoggium-specific. Hoggium is a consumer, but the framework must remain usable by any project with a YAML-driven dev CLI.

Hoggium-specific extensions live in `tools/hogli-commands/hogli_commands/` and are wired via `config.commands_dir` + `config.boot_modules` in `hogli.yaml`.

## What belongs where

| Concern                                                                    | `tools/hogli/` (core, PyPI) | `tools/hogli-commands/` (Hoggium extension) |
| -------------------------------------------------------------------------- | --------------------------- | ------------------------------------------- |
| Command discovery (manifest schema, lazy click, extends)                   | Yes                         | No                                          |
| Categorized help output                                                    | Yes                         | No                                          |
| Telemetry framework (hook registration)                                    | Yes                         | No                                          |
| Generic env file loading (`config.env.files`)                              | Yes                         | No                                          |
| Generic secret-wrapper hook (`config.env.secrets` - file, marker, wrap)    | Yes                         | No                                          |
| Hoggium command implementations (`migrations:run`, `test`, `doctor`...)    | No                          | Yes                                         |
| Hoggium precheck handlers / telemetry properties / hint hooks              | No                          | Yes                                         |
| Knowledge of `1Password` / `op` / `op://` specifically                     | No                          | No - use generic wrap config                |
| Knowledge of `.env.development` / `.env.services` / `.env.local` filenames | No                          | No - declare in `hogli.yaml`                |

## Reviewer checklist for PRs touching `tools/hogli/`

- Is the change generic, or does it bake in knowledge of a specific consumer (Hoggium, a specific secrets tool, a specific filename)?
- If specific, can it move to `tools/hogli-commands/` or be declared in `hogli.yaml` config?
- If new config schema, follow existing pattern (`config.scripts_dir`, `config.commands_dir`, `config.boot_modules`).
- Tests live in `tools/hogli/tests/` and use temp configs/files - no dependency on Hoggium's `hogli.yaml`.

## Env and secrets pattern

Pattern (researched 2026-05-20): generic env-file loading belongs in a task-runner core; secret resolution is a separate wrapper product (`op run`/`doppler run`/`infisical run`/`dotenvx`/`fnox`) invoked around the command. Do not add provider-specific secret resolution to core.

Core (generic):

- `config.env.files: [...]` - dotenv files, loaded in order, first wins; shell env always wins.
- `config.env.secrets.{file, marker, wrap}` - optional wrapper hook. Re-execs under `wrap` when (1) invoked subcommand opts in via `needs_secrets: true`, (2) file contains `marker`, (3) `wrap[0]` is on PATH. Otherwise loads file directly and skips marker-matching lines.
- `HOGLI_SECRETS_WRAPPED=1` - set before wrap re-exec so composite/step chains do not re-prompt.
- `HOGLI_STDOUT_TTY=1|0` - records whether hogli stdout was a terminal (wrap tools may pipe stdout).
- Per-command `needs_secrets: true` - opt-in gate. Built-in `hogli run` always opts in.

Not in core: `op`/`op://`/1Password concepts, and specific file names. Declare them in config.

Hoggium example (`hogli.yaml`):

```yaml
config:
  env:
    files:
      - .env.development
      - .env.services
    secrets:
      file: .env.local
      marker: 'op://'
      wrap: [op, run, --env-file, '{file}', --]
```

Same primitive works for Doppler (`wrap: [doppler, run, --]`), Infisical, Vault, dotenvx, fnox.

## How not to evolve hogli

- No hardcoded filenames in `hogli/cli.py`; read from manifest.
- No tool-specific binary checks in core (`shutil.which("op")` etc.). Use `shutil.which(wrap[0])`.
- No provider-specific install/error messages in core. Core messages must be tool-agnostic.
- No Hoggium-only behavior in `tools/hogli/src/hogli/cli.py`; put it in `tools/hogli-commands/` and register via `boot_modules`.

## HOGLI\_\* environment variable namespace

Check both lists before minting a new name.

Core-reserved (`tools/hogli/src/hogli/`): `HOGLI_DEBUG`, `HOGLI_MANIFEST`, `HOGLI_SECRETS_WRAPPED`, `HOGLI_STDOUT_TTY`, `HOGLI_NESTED_INVOCATION`.

Consumer-owned (`tools/hogli-commands/`): `HOGLI_ENVIRONMENT`, `HOGLI_AGENT`, `HOGLI_ACTOR`, `HOGLI_GIT_HOOK`, `HOGLI_PROCESS_MANAGER`, `HOGLI_NO_HINTS`, `HOGLI_MPROCS_PATH`, `HOGLI_DEVBOX_CODER_URL`, `HOGLI_DEVBOX_CODER_VERSION`, `HOGLI_VERIFY_GATE`.

If core needs a name a consumer already uses (or vice versa), rename rather than overload.

## When in doubt

If a change in `tools/hogli/` may not be generic enough, it probably is not. Ask first, or implement in `tools/hogli-commands/` and promote later if multiple consumers want it.

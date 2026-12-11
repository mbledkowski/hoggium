# Running evals locally and remotely

Use this reference to prepare a machine for the standalone eval harness and choose between local Docker sandboxes and remote Modal sandboxes.
Both providers keep the eval database, Django server, AI gateway, MCP server, Temporal, personhog, case setup, and scoring on the machine running `hogli evals`.
The provider changes only where the coding-agent sandbox runs.
Prefer remote Modal for multi-case sandboxed evals when its prerequisites are available.
Remote sandboxes run in parallel without consuming local Docker memory, which usually shortens the run substantially.
Use local Docker for a single-case smoke test, offline work, or when Modal credentials or a Funnel-capable tailnet are unavailable.
Use a separate machine or an isolated checkout when a run should not share this machine's databases and ports, or when several runs must go at the same time.

## Shared setup

Run evals from the repository root in a mise-activated shell (`direnv` or `mise activate`).
The personhog build needs the Rust toolchain mise provides, plus `pkg-config` and OpenSSL from the host.
When the shell is not already activated, wrap the whole command with `bin/dev-exec`:

```bash
bin/dev-exec hogli evals --list
```

Use `hogli evals` for normal runs.
It loads the repository's `.env`, `.env.local`, `.env.development`, and `.env.services` files, with existing shell variables taking precedence.
Keep personal credentials in the gitignored `.env.local` or in the shell.
The direct `python -m products.posthog_ai.eval_harness.harness` entry point loads only `.env`, so export any other credentials before using it.

The required variables depend on the selected suite and runtime:

| Selection           | Required variables                                              |
| ------------------- | --------------------------------------------------------------- |
| Every suite         | `LLM_GATEWAY_ANTHROPIC_API_KEY`                                 |
| Any sandboxed suite | `SANDBOX_JWT_PRIVATE_KEY` in addition to the variables above    |
| Codex runtime       | `LLM_GATEWAY_OPENAI_API_KEY` in addition to the variables above |
| Modal provider      | `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`, or `~/.modal.toml`   |

The harness reads the provider keys under the `LLM_GATEWAY_` names in the table and hands them to the gateway.
A machine set up for the AI gateway usually holds the same keys as `AI_GATEWAY_ANTHROPIC_API_KEY` and `AI_GATEWAY_OPENAI_API_KEY`, which preflight does not read.
Map them for the run instead of storing a second copy:

```bash
export LLM_GATEWAY_ANTHROPIC_API_KEY="$AI_GATEWAY_ANTHROPIC_API_KEY"
export LLM_GATEWAY_OPENAI_API_KEY="$AI_GATEWAY_OPENAI_API_KEY"
```

Autoevals judges additionally need `OPENAI_API_KEY`. They use a direct OpenAI client, honoring `OPENAI_BASE_URL` when explicitly configured. Braintrust is used locally and needs no API key.

The local-development sandbox JWT key ships in `.env.example` and is normally copied into `.env` as part of repository setup.
Use that key only for local development, never for production.
Preflight reports every missing variable before it starts the database or any services.

Sandboxed suites also need a clone of [`PostHog/ai-gateway`](https://github.com/PostHog/ai-gateway) and `go` on `PATH`, because the harness builds and starts the gateway from that clone.
Clone it wherever suits the machine and point `AI_GATEWAY_REPO` at it:

```bash
git clone git@github.com:PostHog/ai-gateway.git ~/ai-gateway
export AI_GATEWAY_REPO=~/ai-gateway
```

Without `AI_GATEWAY_REPO` the harness looks in `~/Development/ai-gateway`, which a fresh machine does not have.
Keep the clone on a recent `main`.
The harness and the gateway change together, so an old clone or a feature branch can refuse every model request or fail its ledger migration.
The [AI gateway section of the harness README](../../../../products/posthog_ai/eval_harness/README.md#ai-gateway) covers its database and test credits.

List discovered suite IDs before the first real run:

```bash
hogli evals --list
```

Product-owned suites have IDs in the form `<product>/<module>::<function>`.
Start with one suite and one case so setup errors are cheap to diagnose:

```bash
hogli evals '<product>/eval_example::eval_my_thing' --eval '<case-name>'
```

One-shot-only selections do not use a sandbox provider.
Do not pass `--provider`, `--max-sandboxes`, or other sandbox-only flags for them; preflight rejects those flags rather than ignoring them.

The harness also limits the team-cloning and case-seeding phase separately from sandbox concurrency.
That setup limit is one on an ordinary local machine and automatically increases on larger CI machines. Use `--team-setup-concurrency` to override it for one run.
The higher limit lets managed development and CI environments prepare cases in parallel while keeping local ClickHouse memory use conservative.

## Local setup with Docker

Local sandboxed evals use Docker by default.
Install Docker, start the daemon, and confirm the CLI can reach it:

```bash
docker info
```

No manual sandbox-image build is required.
Before a run, the harness checks whether `posthog-sandbox-base` is current and rebuilds it when the Dockerfile or published agent version changed.
The first personhog build and any required image build can take several minutes; later runs reuse their outputs.

Run one case with one live sandbox first:

```bash
hogli evals '<suite-selector>' \
    --eval '<case-name>' \
    --provider docker \
    --max-sandboxes 1
```

`--provider docker` is optional because Docker is the default.
The default local cap is four concurrent sandboxes, and each sandbox is configured for up to 16 GB of memory.
Keep `--max-sandboxes` low unless the host has enough memory for the requested concurrency.

Normal teardown removes each case's container and sweeps leftovers from the current run.
For a failed case that needs container inspection, rerun it with `--keep-sandbox-containers`; remove the retained container after debugging.
Use `--rebuild-sandbox-image` only when a forced image rebuild is part of the diagnosis.

## Remote setup with Modal (preferred)

Remote sandboxed evals use the dedicated `posthog-sandbox-evals` Modal app.
The `modal` CLI comes with the repository's Python environment, so it is on `PATH` inside the mise environment.
Install `tailscale` on the machine yourself.
On Linux, the [install script](https://tailscale.com/download/linux) adds the package and starts `tailscaled`:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
```

Authenticate Modal once:

```bash
modal token new
```

This normally writes `~/.modal.toml`.
For non-interactive environments, set both `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET` instead.

Connect this machine to your tailnet once.
On Linux, also make your user the operator, so the harness can change Funnel config without `sudo`:

```bash
sudo tailscale up
sudo tailscale set --operator="$USER"
```

`tailscale up` prints a login URL, so ask the user to run it in their own terminal.

Funnel additionally needs the `funnel` node attribute granted to the tailnet and this node in the [admin console](https://login.tailscale.com/admin/acls), and HTTPS certificates enabled for the tailnet.
The harness then exposes the local Django API, AI gateway, and MCP server over Tailscale Funnel for the duration of the run, one service per Funnel public port (`443`, `8443`, `10000`).
Do not manually set `SANDBOX_API_URL`, `SANDBOX_AI_GATEWAY_URL`, or `SANDBOX_MCP_URL` for an eval run.

Funnel serves only those three public ports, so the harness refuses to start when your tailnet node already serves one of them rather than clobbering it.
Free the port first — `tailscale funnel --https=443 off`, and likewise for `8443` and `10000`.

Start with one remote sandbox to verify credentials, Funnel, and the remote image build:

```bash
hogli evals '<suite-selector>' \
    --eval '<case-name>' \
    --provider modal \
    --max-sandboxes 1
```

The first Modal run builds the eval image remotely.
Later runs reuse that image until its Dockerfile, build context, or bundled local skills change.
Keep the local process and network connection alive because the remote sandbox calls back into the services running on the local machine.

Modal is unbounded by default. Pass an explicit cap to control model spend and load on local services:

```bash
hogli evals '<product-or-domain>' --provider modal --max-sandboxes 4
```

The harness turns its Funnel mappings off during teardown.
It also terminates each case's task-tagged sandbox and sweeps leftovers belonging to the current run.
Funnel config lives in `tailscaled` and outlives the harness process, so a run killed with `SIGKILL` can leave the three ports public — check with `tailscale serve status` and turn them off by hand.
The Funnel URLs are reachable by anyone on the internet who learns them while the run is active, so do not share them or leave a run unattended after an interruption.

## Long and scripted runs

The harness, the AI gateway and the other local services keep running on your machine with both providers, because Modal sandboxes call back into them.
If the machine sleeps, the run stalls. After it wakes, the remaining cases can fail with `Couldn't get a Hoggium AI token for this run (reason: mint_failed)`.
On macOS, `caffeinate -i` doesn't stop the sleep that closing the lid causes. Keep the machine on power with the lid open, or run on a separate machine.

A script that calls `hogli evals` more than once can share one secrets prompt.
Start the whole script under the wrapper, for example `op run --env-file .env.local -- bash run-evals.sh`, and export `HOGLI_SECRETS_WRAPPED=1` inside it, so each `hogli` call skips its own wrap.
That variable tells hogli the secrets are already resolved, so without the outer wrapper every key stored as a secret reference is missing and preflight stops.
The [hogli README](../../../../tools/hogli/README.md) describes the wrap.

## Diagnosing setup failures

Read the preflight error first; it names the missing executable, credential, or environment variable and gives the expected fix.
Frequent causes are:

- Running outside the mise environment, which makes the personhog Rust build fail on its toolchain or OpenSSL dependencies.
- A stopped Docker daemon in local mode.
- Missing `~/.modal.toml` or incomplete `MODAL_TOKEN_ID` / `MODAL_TOKEN_SECRET` credentials in remote mode.
- A stopped `tailscaled`, a node that is not logged in, or a tailnet without the `funnel` node attribute or HTTPS certificates, which stops Funnel from serving the three remote-reachable services.
- A Funnel public port (`443`, `8443`, `10000`) already serving something else, which the harness refuses to overwrite.
- A Linux user that is not the Tailscale operator, which makes the harness's Funnel commands fail with an access error.
- A missing `PostHog/ai-gateway` clone, or one that is far behind `main`.
- A full disk, which makes ClickHouse refuse writes during case setup.
- A database-backed pytest run in another worktree that migrated the shared test database past this checkout's schema. Demo data setup then fails with an `UndefinedColumn` error. Rerun with `--create-db` to rebuild the database from this checkout's migrations.
- Passing provider flags to a one-shot-only selection.
- Omitting `LLM_GATEWAY_OPENAI_API_KEY` when selecting `--agent-runtime codex`.

Every real invocation mirrors stdout and stderr to `products/posthog_ai/eval_harness/logs/harness/<timestamp>_<id>.log`.
The final terminal line is that transcript's absolute path, and `logs/harness/latest.log` points to the newest run.
After a case starts, its agent log directory contains `<case>.jsonl`, `<case>.artifacts.json`, and `<case>.summary.txt` for deeper debugging.

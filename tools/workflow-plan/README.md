# workflow-plan

Evaluates the `if:` conditions in `.github/workflows/*.yml` and `.depot/workflows/*.yml` the way GitHub does, against synthetic PR, push, schedule, and cancellation scenarios, and reports which jobs and steps run.
The evaluator is GitHub's own [`@actions/expressions`](https://www.npmjs.com/package/@actions/expressions), so operator precedence, coercion, `contains`, `fromJSON`, and the `labels.*.name` filter syntax behave as they do in Actions.

## See a workflow's run plan

```bash
hogli ci:plan .github/workflows/sync-upstream.yml
hogli ci:plan .github/workflows/docker-image-publish.yml --steps build-and-push
```

The table has one row per job and one column per built-in scenario: `draft`, `ready`, and `fork` pull requests, a `queued` merge-queue run, a `merged` push to master, a `scheduled` run, and a `dispatched` run.
A cell reads `▶` for a job that runs, `✗` for one that fails, `⊘` for one that is cancelled, and `.` for a skipped job; a trailing `0` marks a matrix that expands to no cells. A job with `continue-on-error: true` that fails shows `✗`, while its dependents read `needs.<job>.result` as `success`, as on GitHub. A legend under the table repeats this.
In a terminal the header row is bold and every second row has a shaded background; set `NO_COLOR` to turn that off.
Every paths filter is stubbed as if all of its filters matched.
Outputs that scripts produce at runtime are empty, so a job gated on `needs.x.outputs.matrix != ''` shows as skipped and a matrix built from such an output has no cell count.
Where a workflow cannot be planned without such a value, `SCRIPT_STUBS` in `src/scenarios.ts` supplies it per workflow path, for example the release plan output.

## Test the planner

```bash
hogli test:workflows
```

`tests/plan.test.ts` exercises the evaluator with fixture workflows, independently of this fork's workflow files.

## What it does not model

- Trigger-level `on.<event>.paths`, `branches`, and `types` filters. A scenario assumes the workflow was dispatched.
- Concurrency groups and `cancel-in-progress`.
- Matrix expansion beyond a cell count, which the CLI prints as `0` when a job's matrix resolves to no cells.
- Anything a `run:` body does. Step outputs come only from stubs.
- Reusable-workflow calls are planned as one job. Stub their outputs with `jobOutputs`.

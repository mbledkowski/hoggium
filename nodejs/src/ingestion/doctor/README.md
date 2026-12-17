# Pipeline Doctor

Use the `ingestion-pipeline-doctor-nodejs` skill for an architecture overview and convention reference.
The doc-test chapters in `framework/docs/` define the framework patterns.

## Source of truth

The 13 runnable doc-test chapters define all conventions:

```text
nodejs/src/ingestion/framework/docs/
├── 01-introduction.test.ts
├── 02-chunk-pipelines.test.ts
├── 03-concurrent-processing.test.ts
├── 04-sequential-processing.test.ts
├── 05-grouping.test.ts
├── 06-gathering.test.ts
├── 07-result-handling.test.ts
├── 08-side-effects.test.ts
├── 09-ingestion-warnings.test.ts
├── 10-branching.test.ts
├── 11-retries.test.ts
├── 12-filter-map.test.ts
└── 13-conventions.test.ts
```

## Adding conventions

When you add framework features, update the relevant doc-test chapter and skill.

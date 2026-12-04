// Run with: node --test .github/scripts/turbo-discover.test.js

const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const {
    DJANGO_SEGMENTS,
    loadJsonTargets,
    runContext,
    testlessProducts,
} = require('./turbo-discover')

const REPO_ROOT = path.join(__dirname, '..', '..')

function sorted(prefixes) {
    return [...new Set(prefixes)].sort()
}

function matchAll(text, pattern) {
    return [...text.matchAll(pattern)].map((match) => match[1])
}

// The backend test selector and turbo-discover must agree on which segment owns each path.
const SELECTOR = 'tools/snob_backend_test_selection_shadow.py'

function pythonTuple(text, name) {
    const match = text.match(new RegExp(`${name} = \\(([^)]*)\\)`))
    assert.notEqual(match, null, `missing ${name} in ${SELECTOR}`)
    return matchAll(match[1], /"([^"]+)"/g)
}

test('the backend test selector routes files with the same partition', () => {
    const text = fs.readFileSync(path.join(REPO_ROOT, SELECTOR), 'utf8')
    const temporal = pythonTuple(text, '_TEMPORAL_PREFIXES')
    const poe = [...pythonTuple(text, '_POE_PREFIXES'), ...matchAll(text, /path == "([^"]+)"/g)]
    const ignored = pythonTuple(text, '_CORE_IGNORED_PREFIXES')

    assert.deepEqual(sorted(temporal), sorted(DJANGO_SEGMENTS.Temporal.include))
    assert.deepEqual(sorted(poe), sorted(DJANGO_SEGMENTS.CorePOE.include))
    // The selector checks the temporal prefixes first, so Core's exclusion of
    // them is implicit there and explicit in the table.
    const claimedFromCore = temporal.filter((prefix) =>
        DJANGO_SEGMENTS.Core.include.some((include) => prefix.startsWith(include))
    )
    assert.deepEqual(sorted([...ignored, ...claimedFromCore]), sorted(DJANGO_SEGMENTS.Core.exclude))
})

// CorePOE re-runs a slice of Core under the legacy joined person mode, and Core
// runs the same files under the customer-default mode. A CorePOE path outside
// Core's pool therefore runs in the legacy mode only, so a regression under the
// mode customers use goes uncaught. Product tests belong in the product's own
// turbo lane, which is where that path would otherwise be reaching for coverage.
// An include Core also ignores is no better than one it never listed, so both
// halves have to hold. A Core ignore NESTED inside a CorePOE path needs no check:
// CorePOE's ignores are Core's plus its own, so that subtree is out of both legs.
test("the safeguard allowlist stays inside Core's pool", () => {
    for (const prefix of DJANGO_SEGMENTS.CorePOE.include) {
        const included = DJANGO_SEGMENTS.Core.include.some((include) => prefix.startsWith(include))
        const excluded = DJANGO_SEGMENTS.Core.exclude.some((exclude) => prefix.startsWith(exclude))
        assert.ok(
            included && !excluded,
            `${prefix} is in CorePOE but Core does not run it, so it never runs in the default person mode`
        )
    }
})

// The events_json rows skip a listed path that a checkout lacks, and pytest passes a path
// that collects nothing, so a typo, a moved directory, or a directory of runner modules alone
// would drop out of the leg without failing anything. The index covers the paths that the
// sparse checkout of this suite leaves out of the working tree; a FOSS checkout omits ee/
// from the index entirely, so ee/ targets are validated only when ee/ is tracked.
test('every events_json path holds a test module', () => {
    const targets = loadJsonTargets(path.join(REPO_ROOT, '.github/new-events-schema-targets.txt'))
    assert.ok(targets.length > 0)
    const hasEeTree =
        execFileSync('git', ['ls-files', '-z', '--', 'ee'], { cwd: REPO_ROOT })
            .toString()
            .split('\0')
            .filter(Boolean).length > 0
    const applicableTargets = hasEeTree
        ? targets
        : targets.filter((target) => target !== 'ee' && !target.startsWith('ee/'))
    assert.ok(applicableTargets.length > 0)
    for (const target of applicableTargets) {
        const tracked = execFileSync('git', ['ls-files', '-z', '--', target], { cwd: REPO_ROOT })
            .toString()
            .split('\0')
            .filter(Boolean)
        assert.ok(
            tracked.some((file) => /(^|\/)(test_[^/]*|[^/]*_test)\.py$/.test(file)),
            `${target} is listed but holds no test module`
        )
    }
})

test('only a product whose backend:test is a bare echo leaves the matrix', () => {
    const task = (pkg, command) => ({ package: pkg, command })
    const tasks = [
        task('@posthog/products-replay', "echo 'No backend tests'"),
        task('@posthog/products-surveys', 'pytest -c ../../pytest.ini --rootdir ../.. backend/ -v --tb=short'),
        task('@posthog/products-canvas', "echo 'building' && pytest backend/"),
        task('@posthog/products-alerts', 'echo $(pytest backend/)'),
        task('@posthog/products-logs', 'echo hi\npytest backend/'),
        task('@posthog/personhog-proto', "echo 'personhog-proto has no tests'"),
    ]
    assert.deepEqual([...testlessProducts(tasks)], ['replay'])
})

test('the selection event tells draft, ready, and merge-queue runs apart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turbo-discover-run-context-'))
    const saved = { GITHUB_EVENT_PATH: process.env.GITHUB_EVENT_PATH, GITHUB_HEAD_REF: process.env.GITHUB_HEAD_REF }
    const cases = [
        {
            event: { pull_request: { number: 7, draft: true } },
            headRef: 'feature',
            expected: { pr_number: 7, pr_draft: true, merge_queue: false },
        },
        {
            event: { pull_request: { number: 8, draft: false } },
            headRef: 'feature',
            expected: { pr_number: 8, pr_draft: false, merge_queue: false },
        },
        {
            event: { pull_request: { number: 9, draft: true } },
            headRef: 'trunk-merge/pr-9/abc',
            expected: { pr_number: 9, pr_draft: true, merge_queue: true },
        },
        { event: {}, headRef: '', expected: { pr_number: null, pr_draft: null, merge_queue: false } },
        { event: {}, headRef: undefined, expected: { pr_number: null, pr_draft: null, merge_queue: false } },
    ]
    try {
        cases.forEach(({ event, headRef, expected }, index) => {
            const eventPath = path.join(dir, `event-${index}.json`)
            fs.writeFileSync(eventPath, JSON.stringify(event))
            process.env.GITHUB_EVENT_PATH = eventPath
            if (headRef === undefined) {
                delete process.env.GITHUB_HEAD_REF
            } else {
                process.env.GITHUB_HEAD_REF = headRef
            }
            const { pr_number, pr_draft, merge_queue } = runContext()
            assert.deepEqual({ pr_number, pr_draft, merge_queue }, expected, JSON.stringify({ event, headRef }))
        })
    } finally {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) {
                delete process.env[key]
            } else {
                process.env[key] = value
            }
        }
        fs.rmSync(dir, { recursive: true, force: true })
    }
})

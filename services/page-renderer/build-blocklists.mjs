// Build-time step of Dockerfile: compiles the filter lists into serialized engines, so the image
// ships fixed rules and never downloads any at runtime.
import { mkdir, writeFile } from 'node:fs/promises'

import { FiltersEngine } from '@ghostery/adblocker'

const ENGINE_FOR = {
    ads: ['EASYLIST_URL', 'EASYPRIVACY_URL'],
    annoyances: ['ANNOYANCE_URL', 'COOKIE_URL'],
}

async function fetchList(urlEnv) {
    const url = process.env[urlEnv]
    if (!url) {
        throw new Error(`${urlEnv} must be set`)
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok) {
        throw new Error(`fetching ${url} failed with HTTP ${response.status}`)
    }
    const text = await response.text()
    // EasyPrivacy still carries an older header version than the other lists.
    if (!/^\[Adblock Plus \d+\.\d+\]/.test(text)) {
        throw new Error(`${url} did not return a filter list`)
    }
    return text
}

await mkdir('blocklists', { recursive: true })
for (const [name, lists] of Object.entries(ENGINE_FOR)) {
    const filters = await Promise.all(lists.map(fetchList))
    const engine = FiltersEngine.parse(filters.join('\n'))
    await writeFile(`blocklists/${name}.engine`, engine.serialize())
}

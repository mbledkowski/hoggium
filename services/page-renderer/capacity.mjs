// Browsers are the scarce resource: each session (CDP connection or screenshot) owns one, and the
// service refuses more than config.maxSessions at a time instead of queueing.
import { config } from './config.mjs'

let active = 0
let draining = false
const sessions = new Set()

export const isDraining = () => draining
export const activeSessions = () => active

export function acquireSlot() {
    if (draining || active >= config.maxSessions) {
        return false
    }
    active += 1
    return true
}

export function releaseSlot() {
    active -= 1
}

// `end` must close the session's browser and return the slot. Draining happens only on shutdown.
export function trackSession(end) {
    sessions.add(end)
}

export function untrackSession(end) {
    sessions.delete(end)
}

export function drain() {
    draining = true
    for (const end of sessions) {
        end()
    }
}

import type { McpAgent } from '@/commands/mcp/clients'
import type { ProjectToken } from '@/posthog/tokens'

import type { WrittenFile } from './agents-md'
import type { Product, ProductId } from './products'
import type { SourceMode } from './sources/catalog'
import type { StepId } from './state'

// The options of `hog setup`. Each one is an answer, so it counts as soon as it is given.
export interface SetupInput {
    next: boolean
    reason?: string
    products?: ProductId[]
    reviewed?: boolean
}

// What has to happen before `hog setup` can go on. Every instruction is for the agent, and says
// what it asks or tells the person and which command it runs itself.
export type NextAction =
    | { kind: 'run'; command: string; instructions: string }
    | { kind: 'read'; read: string[]; command: string; instructions: string }
    | {
          kind: 'wait'
          command: string
          url: string
          code: string | null
          expiresAt: string
          waitSeconds: number
          maxRunSeconds: number
          pollAfterSeconds: number
          maxRuns: number
          message: string
          instructions: string
      }
    // `message` is the wrap-up to send the person as it is, on the call that finishes setup for an agent.
    | { kind: 'done'; instructions: string; message?: string }

export interface DoneStep {
    step: StepId
    summary: string
}

// `failed` says nothing about whether events arrived.
export type EventsContext = { since: string; query: string } & (
    | { count: number; status: 'found' | 'none' }
    | { count: null; status: 'failed'; error: string }
    | { count: null; status: 'not_checked' }
)

export interface SkillInfo {
    id: string
    name: string
    description: string
}

// Whether the agent running setup has Hoggium's MCP server. `agent` is null when no agent hog can add
// the server to is running it, and `command` then leaves the agent for the person to name.
export interface McpContext {
    agent: McpAgent | null
    configured: boolean
    command: string
    foreign: { path: string } | null
}

// A tool the folder uses whose data Hoggium can import into the data warehouse. `url` opens Hoggium's
// new-source page for it. `signal` says what in the code gave it away, and never holds a `.env` value.
export interface SourceInfo {
    kind: string
    label: string
    mode: SourceMode
    signal: string
    url: string
}

export interface SetupContext {
    folder: string
    configPath: string | null
    host: string | null
    projectId: string | null
    loggedIn: boolean
    // The host of the latest hog login, which setup uses when nothing names a host.
    lastLoginHost?: string
    token?: ProjectToken
    apiHost?: string
    agentsMd?: WrittenFile[]
    events?: EventsContext
    products?: (Product & { chosen: boolean })[]
    enabled?: string[]
    // Hoggium skills that could help in later sessions, at the products step. Agents get the names only.
    skills?: SkillInfo[]
    // Set at the sources step. Undefined when Hoggium's tool catalog couldn't load.
    sources?: SourceInfo[]
    // Hoggium's page that lists every source the scan found, to connect them one after another.
    sourcesIndexUrl?: string
    mcp?: McpContext
    warnings: string[]
}

export interface SetupResult {
    step: StepId
    status: 'in_progress' | 'connected'
    // Why `hog setup` stopped, for scripts. Null once connected.
    code: string | null
    done: DoneStep[]
    next: NextAction
    context: SetupContext
}

export interface Stop {
    code: string
    next: NextAction
}

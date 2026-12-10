import type { McpAgent } from '@/commands/mcp/clients'
import type { ProjectToken } from '@/posthog/tokens'

import type { WrittenFile } from './agents-md'
import type { Product, ProductId } from './products'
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
          message: string
          instructions: string
      }
    // `message` is the wrap-up to send the person as it is, on the call that finishes setup for an agent.
    | { kind: 'done'; instructions: string; message?: string }

export interface DoneStep {
    step: StepId
    summary: string
}

export interface EventsContext {
    since: string
    // Null when hog didn't count, as `hog setup` doesn't at the verify step.
    count: number | null
    query: string
}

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

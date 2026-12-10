import { IconGithub } from '@posthog/icons'

import { IconSlack } from 'lib/lemon-ui/icons'
import { urls } from 'scenes/urls'

import { ProductKey } from '~/queries/schema/schema-general'

import type { ProductPushDisplay } from './navPanelAdShared'

export const DEFAULT_PRODUCT_PUSH_DISPLAY: ProductPushDisplay = {
    accentColor: 'var(--color-accent)',
    tagline:
        "We think your organization would get a lot out of this product - it works with the data you're already sending. Give it a try!",
}

// Shared size for the icon-font surface logos (Slack, GitHub).
const SURFACE_ICON_CLASS = 'text-[64px]'

// One entry per pushable product (see BLESSED_PRODUCT_ORDER / FALLBACK_PRODUCT_ORDER in
// products/growth/backend/product_push/selection.py). Products missing here fall back to
// DEFAULT_PRODUCT_PUSH_DISPLAY, so TAM-scheduled pushes of unlisted products still render.
export const PRODUCT_PUSH_DISPLAY: Partial<Record<ProductKey, ProductPushDisplay>> = {
    [ProductKey.PRODUCT_ANALYTICS]: {
        accentColor: 'var(--color-product-product-analytics-light)',
        tagline:
            'Insights, funnels, trends, and retention - understand exactly what users do in your product, with the events you already send.',
    },
    [ProductKey.WEB_ANALYTICS]: {
        accentColor: 'var(--color-product-web-analytics-light)',
        tagline:
            'Visitors, pageviews, and conversions on one simple dashboard. Like GA, without the pain - and no extra setup, ready for you to use.',
    },
    [ProductKey.SESSION_REPLAY]: {
        accentColor: 'var(--color-product-session-replay-light)',
        tagline:
            'Lights, camera, action - watch real users move through your product and see exactly where they get stuck.',
    },
    [ProductKey.ERROR_TRACKING]: {
        accentColor: 'var(--color-product-error-tracking-light)',
        tagline:
            'Catch exceptions before your users tweet about them - errors grouped, triaged, and linked to the sessions that hit them.',
    },
    [ProductKey.FEATURE_FLAGS]: {
        accentColor: 'var(--color-product-feature-flags-light)',
        tagline: 'Ship to 1% before you ship to everyone. Roll out, target, and roll back - no redeploys needed.',
    },
    [ProductKey.EXPERIMENTS]: {
        accentColor: 'var(--color-product-experiments-light)',
        tagline: 'Stop debating, start testing. Run A/B tests on real users and let the data settle the argument.',
    },
    [ProductKey.CONVERSATIONS]: {
        accentColor: 'var(--color-product-support-light)',
        tagline:
            'Talk to users right inside your product, with their session and event history next to every conversation.',
    },
    [ProductKey.DATA_WAREHOUSE]: {
        accentColor: 'var(--color-product-data-warehouse-light)',
        tagline:
            'Query everything with SQL - your product events plus warehouse sources like Stripe, HubSpot, and Postgres.',
    },
    [ProductKey.AI_OBSERVABILITY]: {
        accentColor: 'var(--color-product-llm-analytics-light)',
        tagline:
            "Traces, costs, and latency for every LLM call - know what your AI is doing, and what it's costing you.",
    },
    [ProductKey.LLM_CLUSTERS]: {
        accentColor: 'var(--color-product-llm-clusters-light)',
        tagline: 'Thousands of AI conversations, automatically grouped into patterns you can actually act on.',
    },
    [ProductKey.LLM_EVALUATIONS]: {
        accentColor: 'var(--color-product-llm-evaluations-light)',
        tagline: 'Grade your LLM outputs at scale and catch regressions before your users do.',
    },
    [ProductKey.LLM_PROMPTS]: {
        accentColor: 'var(--color-product-llm-analytics-light)',
        tagline: 'Version, test, and ship prompt changes without redeploying your app. A little magic, fully tracked.',
    },
    [ProductKey.LOGS]: {
        accentColor: 'var(--color-product-logs-light)',
        tagline: 'Search every log line alongside your product data - no mystery goes unsolved.',
    },
    [ProductKey.SURVEYS]: {
        accentColor: 'var(--color-product-surveys-light)',
        tagline:
            'Ask users what they think inside your product, and read the answers next to the sessions behind them.',
    },
    [ProductKey.REPLAY_VISION]: {
        accentColor: 'var(--color-product-session-replay-light)',
        tagline: 'AI watches your recordings and turns what happens in them into data you can query.',
    },
    [ProductKey.NOTEBOOKS]: {
        accentColor: 'var(--color-product-notebooks-light)',
        tagline:
            'Write up an analysis, a bug hunt, or a launch, with live insights and replays right there in the page.',
    },
    [ProductKey.ENDPOINTS]: {
        accentColor: 'var(--color-product-endpoints-light)',
        tagline: 'Turn a saved query into an API your app can call, with caching and no infrastructure to run.',
    },
    [ProductKey.TOOLBAR]: {
        accentColor: 'var(--color-accent)',
        tagline: 'Click any element on your own site to see how it performs, then turn it into an action.',
    },
    [ProductKey.MCP_ANALYTICS]: {
        accentColor: 'var(--color-product-mcp-analytics-light)',
        tagline: 'See which of your MCP tools agents reach for, how long each call takes, and where they fail.',
    },
    [ProductKey.MARKETING_ANALYTICS]: {
        accentColor: 'var(--color-product-marketing-analytics-light)',
        tagline: 'Track ad spend next to the signups it produced, so you can see which channels are worth the money.',
    },
    [ProductKey.WORKFLOWS]: {
        accentColor: 'var(--color-product-workflows-light)',
        tagline: 'Automate messages and actions triggered by what users actually do in your product.',
    },
    // Surfaces that aren't catalog products carry their own label and destination, and show a logo
    // where there is no hoggie that fits them.
    [ProductKey.SELF_DRIVING]: {
        accentColor: 'var(--color-purple-300)',
        tagline: 'Review findings about your data in your inbox.',
        label: 'Self-driving',
        href: urls.inbox(),
    },
    [ProductKey.POSTHOG_SLACK]: {
        Icon: <IconSlack className={SURFACE_ICON_CLASS} />,
        accentColor: 'var(--color-accent)',
        tagline: 'Ask questions and get answers where your team already works. Add the Hoggium app to Slack.',
        label: 'Hoggium in Slack',
        href: urls.settings('environment-integrations', 'integration-slack'),
    },
    [ProductKey.POSTHOG_GITHUB]: {
        Icon: <IconGithub className={SURFACE_ICON_CLASS} />,
        accentColor: 'var(--color-text-primary)',
        tagline: 'Connect GitHub so Hoggium in Slack and Self-driving can open pull requests, not just suggest fixes.',
        label: 'Connect GitHub',
        href: urls.settings('environment-integrations', 'integration-github'),
    },
}

export function findProductPushDisplay(productKey: string | undefined): ProductPushDisplay | undefined {
    return productKey ? PRODUCT_PUSH_DISPLAY[productKey as ProductKey] : undefined
}

export function getProductPushDisplay(productKey: string): ProductPushDisplay {
    return findProductPushDisplay(productKey) ?? DEFAULT_PRODUCT_PUSH_DISPLAY
}

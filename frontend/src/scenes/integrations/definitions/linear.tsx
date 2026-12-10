import { ICONS } from 'lib/integrations/utils'

import { LinearIntegration } from '../components/Integrations'
import { defineIntegration } from '../integrationDefinition'

export const Linear = defineIntegration(
    {
        slug: 'linear',
        kind: 'linear',
        name: 'Linear',
        logo: ICONS.linear,
        subtitle: 'Turn issues into Linear tickets without leaving Hoggium',
        description: 'Connect Linear to create and link issues directly from Hoggium error tracking and replays.',
        capabilities: [
            'Create Linear issues from error tracking',
            'Link existing Linear issues to Hoggium',
            'Keep engineering work connected to product signals',
        ],
        docsUrl: 'https://posthog.com/docs/error-tracking/integrations',
    },
    LinearIntegration
)

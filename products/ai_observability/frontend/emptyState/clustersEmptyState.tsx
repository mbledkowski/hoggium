import { IconScatter } from '@posthog/icons'

import type { SceneProductEmptyState } from 'lib/components/ProductEmptyState/types'

import { ProductKey } from '~/queries/schema/schema-general'

import { ClustersSetupActions } from '../clusters/ClustersSetupActions'
import { ClustersPreview } from './ClustersPreview'
import { clustersSetupLogic } from './clustersSetupLogic'
import { ClustersWaitingForData } from './ClustersWaitingForData'

export const clustersEmptyState: SceneProductEmptyState = {
    statusLogic: clustersSetupLogic,
    config: {
        productKey: ProductKey.LLM_CLUSTERS,
        productName: 'Clusters',
        skippable: false,
        icon: <IconScatter />,
        accentColor: 'var(--color-product-llm-clusters-light)',
        accentColorDark: 'var(--color-product-llm-analytics-dark)',
        text: {
            'needs-setup': {
                headline: 'Find the patterns in how people use your AI',
                lead: 'Group similar traces, generations, and evaluations to see what people ask for and where things go wrong.',
            },
        },
        WaitingForData: ClustersWaitingForData,
        PrimaryAction: ClustersSetupActions,
        docsUrl: 'https://posthog.com/docs/ai-observability/clusters',
        manualSetupUrl: 'https://posthog.com/docs/ai-observability/installation',
        previewLabel: 'Example: conversations grouped by topic',
        Preview: ClustersPreview,
    },
}

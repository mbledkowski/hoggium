import { useValues } from 'kea'

import { LemonBanner, Link } from '@posthog/lemon-ui'
import { PostHogCaptureOnViewed } from '@posthog/react'

import { preflightLogic } from 'lib/logic/preflightLogic'
import { billingLogic } from 'lib/logic/billing/billingLogic'
import { urls } from 'scenes/urls'

import { ProductKey } from '~/queries/schema/schema-general'

export function ProductAnalyticsOverLimitBanner(): JSX.Element | null {
    const { isProductAtOrOverUsageLimit } = useValues(billingLogic)
    const { proprietaryFeaturesAvailable } = useValues(preflightLogic)

    if (!isProductAtOrOverUsageLimit(ProductKey.PRODUCT_ANALYTICS)) {
        return null
    }

    return (
        <PostHogCaptureOnViewed name="replay-filters-pa-over-limit-banner-shown">
            <LemonBanner
                type="warning"
                className="mx-2 mt-2"
                action={
                    proprietaryFeaturesAvailable
                        ? {
                              children: 'Increase billing limit',
                              to: urls.organizationBilling([ProductKey.PRODUCT_ANALYTICS]),
                              'data-attr': 'replay-filters-pa-over-limit-banner-cta',
                          }
                        : undefined
                }
            >
                Session recordings are filtered using your events. While you've reached the Product analytics limit, new
                events aren't processed, so recent recordings may not show up when you filter.{' '}
                <Link
                    to="https://posthog.com/docs/session-replay/troubleshooting#unable-to-filter-by-user-or-page-properties"
                    target="_blank"
                >
                    Learn more
                </Link>
                .
            </LemonBanner>
        </PostHogCaptureOnViewed>
    )
}

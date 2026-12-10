import { useActions } from 'kea'

import { Link } from '@posthog/lemon-ui'

import { supportLogic } from 'lib/components/Support/supportLogic'
import { LemonBanner } from 'lib/lemon-ui/LemonBanner'
import { LemonTag } from 'lib/lemon-ui/LemonTag/LemonTag'

export function BillingEarlyAccessBanner(): JSX.Element {
    const { openSupportForm } = useActions(supportLogic)

    return (
        <LemonBanner type="info">
            <div className="text-primary">
                <LemonTag type="completion" className="mb-2">
                    EARLY ACCESS
                </LemonTag>
                <p>
                    We're still tinkering with these dashboards - got questions, ideas or bugs?{' '}
                    <Link
                        onClick={() =>
                            openSupportForm({
                                kind: 'support',
                                billing_issue: true,
                                isEmailFormOpen: true,
                            })
                        }
                    >
                        Send them our way
                    </Link>
                    !
                </p>
                <ul className="list-disc list-inside pl-2">
                    <li>Usage data updates daily (UTC) - so today's numbers show up tomorrow</li>
                    <li>Historical spend is calculated using the current subscription plan</li>
                    <li>
                        To further breakdown product usage, check out this{' '}
                        <Link
                            to={`/dashboard?templateFilter=${encodeURIComponent('billable usage')}#newDashboard=modal`}
                        >
                            dashboard template
                        </Link>
                    </li>
                </ul>
            </div>
        </LemonBanner>
    )
}

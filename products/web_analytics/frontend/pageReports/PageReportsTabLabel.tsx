import { useActions, useValues } from 'kea'

import { IconMegaphone } from '@posthog/icons'
import { Tooltip } from '@posthog/lemon-ui'

import { pageReportsTeaserLogic } from './pageReportsTeaserLogic'

export function PageReportsTabLabel(): JSX.Element {
    const { showTeaser } = useValues(pageReportsTeaserLogic)
    const { hoverTeaser } = useActions(pageReportsTeaserLogic)

    if (!showTeaser) {
        return <>Page reports</>
    }

    return (
        <Tooltip
            title={
                <div className="flex flex-col gap-1 max-w-60">
                    <span className="font-semibold">New and improved!</span>
                    <span>
                        Page reports now lists every page with its Google and AI traffic. Open any page for its full
                        report.
                    </span>
                </div>
            }
            placement="bottom"
        >
            <span
                className="group inline-flex items-center gap-1"
                onMouseEnter={hoverTeaser}
                data-attr="page-reports-teaser"
            >
                <span>Page reports</span>
                <IconMegaphone className="size-3.5 text-secondary" aria-hidden />
            </span>
        </Tooltip>
    )
}

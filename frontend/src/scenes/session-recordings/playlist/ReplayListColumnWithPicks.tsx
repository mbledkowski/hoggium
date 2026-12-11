import { useActions, useMountedLogic, useValues } from 'kea'
import { ReactNode } from 'react'

import { playerSettingsLogic } from 'scenes/session-recordings/player/playerSettingsLogic'

import { QuillHighlightPicksList } from 'products/replay_vision/frontend/replay_scanners/components/QuillHighlightPicksList'
import { highlightPicksLogic } from 'products/replay_vision/frontend/replay_scanners/highlightPicksLogic'
import { highlightPicksStarterLogic } from 'products/replay_vision/frontend/replay_scanners/highlightPicksStarterLogic'

import { ReplayListColumn } from './ReplayListColumn'

interface ReplayListColumnWithPicksProps {
    logicKey: string
    recordingsList: ReactNode
    collections?: boolean
    /** Set when the proprietary gateway is unavailable. The entry stays visible and nothing is fetched. */
    picksDisabledReason?: string
}

export function ReplayListColumnWithPicks({
    logicKey,
    recordingsList,
    collections,
    picksDisabledReason,
}: ReplayListColumnWithPicksProps): JSX.Element {
    if (picksDisabledReason) {
        return (
            <ReplayListColumn
                logicKey={logicKey}
                recordingsList={recordingsList}
                collections={collections}
                picksMode={null}
                picksDisabledReason={picksDisabledReason}
            />
        )
    }
    return <AvailablePicksColumn logicKey={logicKey} recordingsList={recordingsList} collections={collections} />
}

function AvailablePicksColumn({
    logicKey,
    recordingsList,
    collections,
}: Pick<ReplayListColumnWithPicksProps, 'logicKey' | 'recordingsList' | 'collections'>): JSX.Element {
    const picksLogic = useMountedLogic(highlightPicksLogic)
    const { effectiveListMode, unwatchedCount } = useValues(picksLogic)
    const { setListMode } = useActions(picksLogic)
    const { setPlaylistCollapsed } = useActions(playerSettingsLogic)
    useMountedLogic(highlightPicksStarterLogic(picksLogic.props))

    return (
        <ReplayListColumn
            logicKey={logicKey}
            recordingsList={recordingsList}
            collections={collections}
            picksList={<QuillHighlightPicksList onCollapse={() => setPlaylistCollapsed(true)} />}
            picksMode={effectiveListMode}
            unwatchedPicksCount={unwatchedCount}
            onPicksSelected={(selected) => setListMode(selected ? 'picks' : 'recordings')}
        />
    )
}

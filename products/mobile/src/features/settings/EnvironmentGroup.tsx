import type { ReactElement } from 'react'

import { usePushStore } from '@/features/notifications/pushStore'

import { type AppVariant, appVariant, type HostKind, hostKind } from '@/lib/environment'

import { SettingsGroup } from './SettingsGroup'
import { SettingsRow } from './SettingsRow'

const VARIANT_NAMES: Record<AppVariant, string> = {
    development: 'Development',
    preview: 'Preview',
    production: 'Production',
}

const HOST_KIND_NAMES: Record<HostKind, string> = {
    local: 'Local',
    custom: 'Self-hosted',
}

/** Internal builds only: which build and API host this device runs. */
export function EnvironmentGroup({ host }: { host: string | null }): ReactElement {
    const pushToken = usePushStore((state) => state.token)
    return (
        <SettingsGroup title="Environment" testID="settings-environment">
            {pushToken ? <SettingsRow label="Push token" value={pushToken} monoValue /> : null}
            <SettingsRow label="Build" value={VARIANT_NAMES[appVariant]} />
            <SettingsRow label="API host" value={host ? HOST_KIND_NAMES[hostKind(host)] : 'Not signed in'} />
        </SettingsGroup>
    )
}

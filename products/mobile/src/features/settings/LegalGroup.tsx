import type { ReactElement } from 'react'

import { deleteAccountUrl, openLegalLink } from '@/lib/legalLinks'

import { SettingsGroup } from './SettingsGroup'
import { SettingsLinkRow } from './SettingsLinkRow'

/** `accountHost` is the signed-in host, or null in demo mode and when signed out, which hides Delete account. */
export function LegalGroup({ accountHost }: { accountHost: string | null }): ReactElement | null {
    if (!accountHost) {
        return null
    }
    return (
        <SettingsGroup
            title="Account actions"
            footer="Delete account opens your Hoggium account settings in the browser."
            testID="settings-legal"
        >
            <SettingsLinkRow
                label="Delete account"
                onPress={() => openLegalLink('delete_account', deleteAccountUrl(accountHost), 'settings')}
                testID="settings-delete-account"
            />
        </SettingsGroup>
    )
}

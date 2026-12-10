import { Linking } from 'react-native'

import { track } from './analytics'

/** The web app's Delete account section. The app cannot delete an account itself. */
export function deleteAccountUrl(host: string): string {
    return `${host}/settings/user-danger-zone`
}

export type LegalLink = 'delete_account'

export function openLegalLink(link: LegalLink, url: string, surface: 'settings'): void {
    track('mobile_legal_link_opened', { link, surface })
    Linking.openURL(url).catch(() => undefined)
}

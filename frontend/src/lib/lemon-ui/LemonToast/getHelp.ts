import { getAppContext } from 'lib/utils/getAppContext'

export type GetHelpAction = () => void

/**
 * Where people without in-app support end up: self-hosted instances, the toolbar, the exporter.
 * The docs page lists the channels open to each plan.
 * Only offered when proprietary features are available on this installation.
 */
export function openSupportOptions(utmCampaign: string = 'error-toast'): void {
    // `noopener` because window.open, unlike an <a target="_blank">, leaves window.opener reachable
    // by the opened page.
    window.open(
        `https://posthog.com/docs/support-options?utm_medium=in-product&utm_campaign=${utmCampaign}`,
        '_blank',
        'noopener'
    )
}

let getHelpAction: GetHelpAction = openSupportOptions

/**
 * Replaces what the error toast's "Get help" button does. The app registers the in-product support
 * form in `bootApp()`; bundles without one (toolbar, exporter) keep the docs fallback.
 * A seam rather than a direct call because `supportLogic` already imports the toast module, so
 * reaching back into it from here would close a cycle.
 */
export function setGetHelpAction(action: GetHelpAction): void {
    getHelpAction = action
}

/** Restores the docs fallback. Test-only: keeps a registered action from leaking across tests. */
export function resetGetHelpAction(): void {
    getHelpAction = openSupportOptions
}

/** Whether the "Get help" action has anywhere to send the person on this installation. */
export function isGetHelpAvailable(): boolean {
    const preflight = getAppContext()?.preflight
    // Absent before preflight loads / outside the app: keep today's behavior.
    if (!preflight) {
        return true
    }
    return preflight.proprietary_features_available !== false
}

export function getHelp(): void {
    if (!isGetHelpAvailable()) {
        return
    }
    getHelpAction()
}

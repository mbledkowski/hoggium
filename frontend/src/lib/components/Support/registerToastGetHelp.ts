import { setGetHelpAction } from 'lib/lemon-ui/LemonToast/getHelp'

import { openInAppSupport } from './openInAppSupport'

let registered = false

/** Points the error toast's "Get help" button at in-app support instead of the docs fallback. */
export function registerToastGetHelp(): void {
    registered = true
    setGetHelpAction(openInAppSupport)
}

/** Whether the app registered its in-app support as the toast's "Get help" action. */
export function isToastGetHelpRegistered(): boolean {
    return registered
}

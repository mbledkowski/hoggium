import { useValues } from 'kea'
import { createPortal } from 'react-dom'

import { IconX } from '@posthog/icons'

import { Logomark } from 'lib/brand'
import { useFloatingContainer } from 'lib/hooks/useFloatingContainerContext'

import { toolbarConfigLogic } from '~/toolbar/shared/toolbarConfigLogic'

interface UiHostConfigModalProps {
    visible: boolean
    onClose: () => void
}

export function UiHostConfigModal({ visible, onClose }: UiHostConfigModalProps): JSX.Element | null {
    const { uiHost } = useValues(toolbarConfigLogic)
    const floatingContainer = useFloatingContainer()

    if (!visible || !floatingContainer) {
        return null
    }

    return createPortal(
        <div
            className="UiHostConfigModal"
            onClick={onClose}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
        >
            <div className="UiHostConfigModal__content" onClick={(e) => e.stopPropagation()}>
                <button className="UiHostConfigModal__close" onClick={onClose} aria-label="Close">
                    <IconX />
                </button>
                <div className="UiHostConfigModal__branding">
                    <Logomark variant="mono" size="lg" />
                </div>
                <div className="UiHostConfigModal__header">
                    <strong>Hoggium could not be reached</strong>
                </div>
                <p>
                    The toolbar tried to connect to the Hoggium app at <code>{uiHost}</code> but could not reach it.
                    This happens when you use a reverse proxy for <code>api_host</code>. The toolbar needs to know the
                    direct URL of the Hoggium app to authenticate.
                </p>
                <p>
                    Add <code>ui_host</code> to your posthog-js initialisation to point directly to Hoggium:
                </p>
                <pre className="UiHostConfigModal__code">
                    {`posthog.init('<ph_project_api_key>', {
    api_host: '${uiHost}', // your reverse proxy
    ui_host: '<ph_app_host>',  // see note below
})`}
                </pre>
                <p className="UiHostConfigModal__hint">
                    Replace <code>{'<ph_app_host>'}</code> with the URL you open Hoggium at, for example{' '}
                    <code>https://hoggium.example.com</code>.
                </p>
            </div>
        </div>,
        floatingContainer
    )
}

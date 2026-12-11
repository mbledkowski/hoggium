import { useValues } from 'kea'
import posthog from 'posthog-js'
import { useEffect, useMemo, useState } from 'react'

import { IconInfo } from '@posthog/icons'
import { LemonButton, Tooltip } from '@posthog/lemon-ui'

import { LemonModal } from 'lib/lemon-ui/LemonModal'
import { withInertLinks } from 'scenes/hog-functions/email-templater/emailPreviewHtml'
import { emailTemplaterLogic, htmlAsSent } from 'scenes/hog-functions/email-templater/emailTemplaterLogic'

import { sentDoc } from '../emailEditorAdapter'
import { renderEmailHtml } from '../renderEmailHtml'

/** Shown on an old-editor email in the new editor, where it's converted but not yet saved. */
function ConvertedNotice(): JSX.Element | null {
    const { logicProps, emailConversion, convertedEmailDocument, emailVariableSyntax } = useValues(emailTemplaterLogic)
    const [comparing, setComparing] = useState(false)
    const html = htmlAsSent(logicProps.type, logicProps.value?.html ?? '')
    // Both previews parse a whole email, so they're only built while the comparison is open.
    const currentPreview = useMemo(() => (comparing ? withInertLinks(html) : ''), [comparing, html])
    const convertedPreview = useMemo(
        () =>
            comparing && convertedEmailDocument
                ? withInertLinks(renderEmailHtml(sentDoc(convertedEmailDocument.doc, emailVariableSyntax)))
                : '',
        [comparing, convertedEmailDocument, emailVariableSyntax]
    )
    useEffect(() => {
        if (comparing) {
            // pinned: analytics event name and property, renaming breaks dashboards
            posthog.capture('email editor conversion compared', { email_type: logicProps.type })
        }
    }, [comparing, logicProps.type])
    if (!convertedEmailDocument) {
        return null
    }
    return (
        <>
            <Tooltip
                title={
                    <>
                        This email was made in the old editor. Nothing changes until you edit it
                        {emailConversion?.notKept.length
                            ? `, and editing won't keep ${emailConversion.notKept.join(', ')}.`
                            : '.'}
                        {emailConversion?.keptAsHtml?.length
                            ? ` Parts with ${emailConversion.keptAsHtml.join(', ')} keep their old HTML, which you can edit as code.`
                            : ''}
                    </>
                }
            >
                <LemonButton
                    size="xsmall"
                    icon={<IconInfo />}
                    data-attr="email-editor-compare"
                    onClick={() => setComparing(true)}
                >
                    Compare with old editor
                </LemonButton>
            </Tooltip>
            <LemonModal
                isOpen={comparing}
                onClose={() => setComparing(false)}
                title="The email now and in the new editor"
                width={1100}
            >
                <div className="ph-no-capture grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1 min-w-0">
                        <span className="text-xs font-semibold">Now</span>
                        <iframe
                            title="Current email"
                            sandbox=""
                            srcDoc={currentPreview}
                            className="w-full h-[60vh] border bg-white"
                        />
                    </div>
                    <div className="flex flex-col gap-1 min-w-0">
                        <span className="text-xs font-semibold">New editor</span>
                        <iframe
                            title="Converted email"
                            sandbox=""
                            srcDoc={convertedPreview}
                            className="w-full h-[60vh] border bg-white"
                            data-attr="email-editor-convert-preview"
                        />
                    </div>
                </div>
            </LemonModal>
        </>
    )
}

export const EmailEditorSwitch = { ConvertedNotice }

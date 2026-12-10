import { useActions, useMountedLogic, useValues } from 'kea'

import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from '@hoggium/quill'

import { exportsLogic } from 'lib/components/ExportButton/exportsLogic'
import { preflightLogic } from 'lib/logic/preflightLogic'

import type { ExportButtonItem } from './ExportButton'
import { exportButtonItemAttributes } from './exportButtonItemAttributes'
import { getExportRendererDisabledReason } from './exportStatus'

export function QuillExportFileTypeItems({ items }: { items: ExportButtonItem[] }): JSX.Element {
    useMountedLogic(exportsLogic)
    const { preflight } = useValues(preflightLogic)
    const { startExport } = useActions(exportsLogic)

    return (
        <DropdownMenuGroup>
            <DropdownMenuLabel>File type</DropdownMenuLabel>
            {items.map(({ title, ...triggerExportProps }, i) => {
                const { extension, target, body } = exportButtonItemAttributes(triggerExportProps)
                return (
                    <DropdownMenuItem
                        key={i}
                        onClick={() => startExport(triggerExportProps)}
                        data-attr={`export-button-${extension}`}
                        disabledReason={getExportRendererDisabledReason(
                            preflight,
                            triggerExportProps.export_format
                        )}
                        data-ph-capture-attribute-export-target={target}
                        data-ph-capture-attribute-export-body={body.length ? JSON.stringify(body) : null}
                    >
                        {title ? title : `.${extension}`}
                    </DropdownMenuItem>
                )
            })}
        </DropdownMenuGroup>
    )
}

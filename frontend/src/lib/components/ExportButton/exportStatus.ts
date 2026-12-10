import { ExportedAssetType, ExporterFormat, PreflightStatus } from '~/types'

const LONG_RUNNING_FORMATS = new Set<ExporterFormat>([ExporterFormat.MP4, ExporterFormat.WEBM, ExporterFormat.GIF])

// PNG and PDF are rendered server-side in the instance's page renderer; every other format is built
// from query results. A browser-side capture ("Copy as PNG") needs nothing from the server either.
const RENDERED_FORMATS = new Set<ExporterFormat>([ExporterFormat.PNG, ExporterFormat.PDF])

export const NO_PAGE_RENDERER_DISABLED_REASON =
    'Rendered exports need a page renderer, and this instance has none configured. An administrator can connect one.'

export function getExportRendererDisabledReason(
    preflight: PreflightStatus | null | undefined,
    format: ExporterFormat
): string | undefined {
    return preflight?.image_exports_available === false && RENDERED_FORMATS.has(format)
        ? NO_PAGE_RENDERER_DISABLED_REASON
        : undefined
}

export function isLongRunningExportFormat(format: ExporterFormat | undefined | null): boolean {
    return !!format && LONG_RUNNING_FORMATS.has(format)
}

export type ExportPendingStatus = 'rendering_video' | 'pending'

export function getExportPendingStatus(asset: ExportedAssetType): ExportPendingStatus | null {
    if (asset.has_content || asset.exception) {
        return null
    }
    if (isLongRunningExportFormat(asset.export_format)) {
        return 'rendering_video'
    }
    return 'pending'
}

export function getExportPendingLabel(asset: ExportedAssetType): string | null {
    const status = getExportPendingStatus(asset)
    if (status === 'rendering_video') {
        return 'Rendering video — usually takes several minutes'
    }
    if (status === 'pending') {
        return 'Preparing export…'
    }
    return null
}

// A whole-session video longer than this cannot render inside the rasterizer's time budget. The
// backend does not refuse such exports, so this check is what stops a doomed render from starting.
export const MAX_EXPORTABLE_RECORDING_SECONDS = 3 * 60 * 60

export function getVideoExportDisabledReason(recordingDurationMs: number | undefined): string | undefined {
    if (recordingDurationMs === undefined) {
        return undefined
    }
    if (recordingDurationMs / 1000 <= MAX_EXPORTABLE_RECORDING_SECONDS) {
        return undefined
    }
    const hours = MAX_EXPORTABLE_RECORDING_SECONDS / 3600
    return `This recording is longer than ${hours} hours, which is too long to export as one video. Use the clip button to export part of it.`
}

export function getExportDisabledReason(asset: ExportedAssetType): string | undefined {
    if (asset.exception) {
        return asset.exception
    }
    if (asset.has_content) {
        return undefined
    }
    if (isLongRunningExportFormat(asset.export_format)) {
        return 'Video export is still rendering — this usually takes several minutes'
    }
    return 'Export not ready yet'
}

import './Maplibre.scss'
import 'maplibre-gl/dist/maplibre-gl.css'

import { DARK, LIGHT, layers } from '@protomaps/basemaps'
import { useValues } from 'kea'
import maplibregl, { Marker, Map as RawMap } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import { useEffect, useRef } from 'react'
import useResizeObserver from 'use-resize-observer'

import { themeLogic } from 'lib/logic/themeLogic'
import { getAppContext } from 'lib/utils/getAppContext'

const protocol = new Protocol()
maplibregl.addProtocol('pmtiles', protocol.tile)

/**
 * Operator-supplied basemap. Hoggium ships no hosted tiles: a deployment that wants maps builds or
 * hosts its own Protomaps PMTiles archive and glyph set and exposes both URLs in the preflight
 * payload. Without them the map renders its unavailable state and makes no request.
 */
function basemapUrls(): { tiles: string | undefined; glyphs: string | undefined } {
    const preflight = getAppContext()?.preflight
    return {
        tiles: preflight?.map_tiles_url ?? undefined,
        glyphs: preflight?.map_glyphs_url ?? undefined,
    }
}

const SOURCE_ID = 'basemap'

function pmtilesUrl(url: string): string {
    return url.startsWith('pmtiles://') ? url : `pmtiles://${url}`
}

/** Latitude and longtitude in degrees (+lat is east, -lat is west, +lon is south, -lon is north). */
export interface MapProps {
    /** Coordinates to center the map on by default. */
    center: [number, number]
    /** Markers to show. */
    markers?: Marker[]
    /** Map container class names. */
    className?: string
}

export function Map({ className, ...rest }: MapProps): JSX.Element {
    const { tiles, glyphs } = basemapUrls()
    if (!tiles || !glyphs) {
        return (
            <div className={`w-full h-full flex flex-col items-center justify-center text-secondary p-3 ${className}`}>
                <h1>Map unavailable</h1>
                <p>This instance has no basemap configured.</p>
            </div>
        )
    }

    return <MapComponent className={className} tiles={tiles} glyphs={glyphs} {...rest} />
}

export function MapComponent({
    center,
    markers,
    className,
    tiles,
    glyphs,
}: MapProps & { tiles?: string; glyphs?: string }): JSX.Element {
    const mapContainer = useRef<HTMLDivElement>(null)
    const map = useRef<RawMap | null>(null)

    const { isDarkModeOn } = useValues(themeLogic)

    useEffect(() => {
        map.current = new RawMap({
            container: mapContainer.current as HTMLElement,
            style: {
                version: 8,
                glyphs: glyphs ?? '',
                sources: {
                    [SOURCE_ID]: {
                        type: 'vector',
                        url: pmtilesUrl(tiles ?? ''),
                        attribution:
                            '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org">OpenStreetMap</a>',
                    },
                },
                layers: layers(SOURCE_ID, isDarkModeOn ? DARK : LIGHT),
            },
            center,
            zoom: 4,
            maxZoom: 10,
        })
        if (markers) {
            for (const marker of markers) {
                marker.addTo(map.current)
            }
        }
        return () => {
            map.current?.remove()
            map.current = null
        }
    }, [isDarkModeOn]) // oxlint-disable-line react-hooks/exhaustive-deps

    useResizeObserver({
        ref: mapContainer,
        onResize: () => {
            if (map.current) {
                map.current.resize()
            }
        },
    })

    return <div ref={mapContainer} className={className} />
}

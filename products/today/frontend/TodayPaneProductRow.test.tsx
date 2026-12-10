import '@testing-library/jest-dom'

import { cleanup, render } from '@testing-library/react'

import { preflightLogic } from 'lib/logic/preflightLogic'
import { Scene } from 'scenes/sceneTypes'

import { SidebarSearchList } from '~/layout/today/sidebar/SidebarSearchList'
import { initKeaTests } from '~/test/init'
import { PreflightStatus } from '~/types'

import { TodayPaneProductRow } from './TodayPaneProductRow'

function renderStarredRow(key: string, item: { path: string; sceneKey: Scene; href: string }): HTMLElement | null {
    render(
        <SidebarSearchList query="" onQueryChange={() => {}} searchLabel="Search Home" dataAttr="home-sidebar-search">
            <TodayPaneProductRow
                product={{ key, label: item.path, href: item.href, item, matchPaths: [] }}
                active={false}
                dataAttr="home-sidebar-starred"
            />
        </SidebarSearchList>
    )
    return document.querySelector(`[data-attr="home-sidebar-starred-${key}"]`)
}

describe('TodayPaneProductRow', () => {
    afterEach(cleanup)

    it.each([false, true])(
        'disables a starred proprietary product unless proprietary features are available=%s',
        (available) => {
            initKeaTests()
            preflightLogic.actions.loadPreflightSuccess({
                proprietary_features_available: available,
            } as PreflightStatus)

            const experiments = renderStarredRow('experiments', {
                path: 'Experiments',
                sceneKey: Scene.Experiments,
                href: '/experiments',
            })
            if (available) {
                expect(experiments).not.toHaveAttribute('aria-disabled', 'true')
            } else {
                expect(experiments).toHaveAttribute('aria-disabled', 'true')
            }

            cleanup()
            expect(
                renderStarredRow('feature-flags', {
                    path: 'Feature flags',
                    sceneKey: Scene.FeatureFlags,
                    href: '/feature_flags',
                })
            ).not.toHaveAttribute('aria-disabled', 'true')
        }
    )
})

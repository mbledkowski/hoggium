jest.mock('scenes/userLogic', () => require('~/toolbar/shared/shims/userLogic'))
jest.mock('~/models/membersLogic', () => require('~/toolbar/shared/shims/membersLogic'))
jest.mock('scenes/sceneLogic', () => require('~/toolbar/shared/shims/sceneLogic'))
jest.mock('scenes/teamLogic', () => require('~/toolbar/shared/shims/teamLogic'))
jest.mock('lib/logic/featureFlagLogic', () => require('~/toolbar/shared/shims/featureFlagLogic'))
jest.mock('lib/api', () => ({
    __esModule: true,
    default: { get: jest.fn().mockResolvedValue(null), update: jest.fn().mockResolvedValue(null) },
}))


import { initKeaTests } from '~/test/init'
import { toolbarConfigLogic } from '~/toolbar/shared/toolbarConfigLogic'
import { AppContext } from '~/types'


describe('shim consumer integration', () => {
    beforeEach(() => {
        window.POSTHOG_APP_CONTEXT = { current_user: null } as unknown as AppContext
        initKeaTests(false)
        toolbarConfigLogic.build({ apiURL: 'http://localhost' }).mount()
        jest.clearAllMocks()
    })

    describe('themeLogic with shims', () => {
        it('mounts without error and provides isDarkModeOn', async () => {
            // eslint-disable-next-line no-restricted-imports -- testing shim layer requires real import
            const { themeLogic } = await import('~/layout/navigation-3000/themeLogic')
            const logic = themeLogic.build()
            logic.mount()

            expect(typeof logic.values.isDarkModeOn).toBe('boolean')
        })

        it('isDarkModeOn falls through to system preference when sceneConfig is null', async () => {
            // eslint-disable-next-line no-restricted-imports -- testing shim layer requires real import
            const { themeLogic } = await import('~/layout/navigation-3000/themeLogic')
            const logic = themeLogic.build()
            logic.mount()

            const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
            expect(logic.values.isDarkModeOn).toBe(systemPrefersDark)
        })
    })

    describe('teamLogic shim contract', () => {
        it('provides weekStartDay for DateFilter', () => {
            const { teamLogic } = require('scenes/teamLogic')
            teamLogic.mount()
            expect(teamLogic.values.weekStartDay).toBe(0)
            expect(teamLogic.values.timezone).toBe('UTC')
        })
    })
})

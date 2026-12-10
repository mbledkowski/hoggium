import { buildGithubDisconnectDescription } from './githubDisconnectCopy'

describe('buildGithubDisconnectDescription', () => {
    it.each([
        [
            'project scope, last reference',
            false,
            'project' as const,
            'This uninstalls the Hoggium app from acme-org on GitHub and disconnects it from every Hoggium project and personal account that uses it.',
        ],
        [
            'project scope, shared',
            true,
            'project' as const,
            'This project stops using GitHub. The Hoggium app stays installed on GitHub because other projects or accounts still use it.',
        ],
        [
            'account scope, shared',
            true,
            'account' as const,
            'Your account stops using GitHub. The Hoggium app stays installed on GitHub because other projects or accounts still use it.',
        ],
        [
            'account scope, last reference',
            false,
            'account' as const,
            'This uninstalls the Hoggium app from acme-org on GitHub and disconnects it from every Hoggium project and personal account that uses it.',
        ],
    ])('%s', (_name, installationShared, scope, expected) => {
        expect(buildGithubDisconnectDescription('acme-org', installationShared, scope)).toBe(expected)
    })
})

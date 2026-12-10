import { existsSync } from 'node:fs'
import { join } from 'node:path'

import type { ConfigContext, ExpoConfig } from 'expo/config'

import variantTable from './src/lib/appVariants.json'


type AppVariant = keyof typeof variantTable.variants

function isAppVariant(value: string): value is AppVariant {
    return Object.hasOwn(variantTable.variants, value)
}

// APP_VARIANT selects the build identity (development, preview, or production).
// A plain local run has none and gets the production identity; the app still treats a Metro bundle as development.
function readVariant(): AppVariant {
    const value = process.env.APP_VARIANT
    if (value === undefined || value === '') {
        return 'production'
    }
    if (!isAppVariant(value)) {
        throw new Error(`APP_VARIANT must be development, preview or production, not "${value}".`)
    }
    return value
}

// Locally, a google-services.json next to this file is used when it exists, or set GOOGLE_SERVICES_JSON.
function googleServicesFile(projectRoot: string): string | undefined {
    if (process.env.GOOGLE_SERVICES_JSON) {
        return process.env.GOOGLE_SERVICES_JSON
    }
    return existsSync(join(projectRoot, 'google-services.json')) ? './google-services.json' : undefined
}

const ICONS: Record<AppVariant, { png: string; adaptive: string; ios: string }> = {
    development: {
        png: './assets/icon-dev.png',
        adaptive: './assets/adaptive-icon-dev.png',
        ios: './assets/app-dev.icon',
    },
    preview: {
        png: './assets/icon-preview.png',
        adaptive: './assets/adaptive-icon-preview.png',
        ios: './assets/app-preview.icon',
    },
    production: { png: './assets/icon.png', adaptive: './assets/adaptive-icon.png', ios: './assets/app.icon' },
}

function readAppLinkHosts(): string[] {
    const raw = process.env.EXPO_PUBLIC_APP_LINK_HOSTS ?? ''
    return raw
        .split(',')
        .map((host) => host.trim())
        .filter(Boolean)
}

export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
    const variant = readVariant()
    const { name, idSuffix, scheme } = variantTable.variants[variant]
    const appId = `${variantTable.productionAppIds.ios}${idSuffix}`
    const androidPackage = `${variantTable.productionAppIds.android}${idSuffix}`
    // The widget target and both Swift readers of the shared store derive the same name from the bundle id.
    const appGroup = `group.${appId}`
    const icons = ICONS[variant]
    const appLinkHosts = readAppLinkHosts()

    return {
        ...config,
        name,
        slug: 'hoggium',
        scheme,
        version: '1.16.0',
        orientation: 'default',
        userInterfaceStyle: 'automatic',
        icon: icons.png,
        ios: {
            icon: icons.ios,
            bundleIdentifier: appId,
            ...(appLinkHosts.length > 0
                ? { associatedDomains: appLinkHosts.map((host) => `applinks:${host}`) }
                : {}),
            // Local device builds sign automatically with this team.
            appleTeamId: process.env.APPLE_TEAM_ID,
            supportsTablet: false,
            entitlements: {
                // Shared with the chart widget extension, which reads the snapshots the app writes.
                'com.apple.security.application-groups': [appGroup],
            },
            infoPlist: {
                CFBundleDisplayName: name,
                ITSAppUsesNonExemptEncryption: false,
                'com.posthog.posthog.CAPTURE_PUSH_NOTIFICATION_OPENED': false,
            },
            // Expo merges these into the template's manifest, which already declares the reasons React Native needs.
            privacyManifests: {
                NSPrivacyTracking: false,
                NSPrivacyAccessedAPITypes: [
                    {
                        NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
                        // 1C8F.1 covers the App Group suite that the widget sync writes.
                        NSPrivacyAccessedAPITypeReasons: ['CA92.1', '1C8F.1'],
                    },
                    {
                        NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
                        NSPrivacyAccessedAPITypeReasons: ['C617.1'],
                    },
                    {
                        NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
                        NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
                    },
                ],
                NSPrivacyCollectedDataTypes: [
                    collected('NSPrivacyCollectedDataTypeUserID', ['AppFunctionality', 'Analytics']),
                    collected('NSPrivacyCollectedDataTypeDeviceID', ['AppFunctionality', 'Analytics']),
                    collected('NSPrivacyCollectedDataTypeProductInteraction', ['Analytics']),
                    collected('NSPrivacyCollectedDataTypeEmailAddress', ['AppFunctionality']),
                    collected('NSPrivacyCollectedDataTypeName', ['AppFunctionality']),
                    // Optional operator-configured analytics may derive a coarse location from request IP.
                    collected('NSPrivacyCollectedDataTypeCoarseLocation', ['Analytics']),
                    // Chat messages the user sends to Hoggium AI.
                    collected('NSPrivacyCollectedDataTypeOtherUserContent', ['AppFunctionality']),
                    // Photos the user attaches to a Hoggium AI chat.
                    collected('NSPrivacyCollectedDataTypePhotosorVideos', ['AppFunctionality']),
                ],
            },
        },
        android: {
            package: androidPackage,
            // A pathPattern cannot exclude a path, so it requires the hyphen of a report UUID. That keeps
            // web-only `/inbox/reports/triage` in the browser.
            ...(appLinkHosts.length > 0
                ? {
                      intentFilters: [
                          {
                              action: 'VIEW',
                              autoVerify: true,
                              data: appLinkHosts.map((host) => ({
                                  scheme: 'https',
                                  host,
                                  pathPattern: '/project/.*/inbox/reports/.*-.*',
                              })),
                              category: ['BROWSABLE', 'DEFAULT'],
                          },
                      ],
                  }
                : {}),
            googleServicesFile: googleServicesFile(projectRoot),
            adaptiveIcon: {
                foregroundImage: icons.adaptive,
                backgroundColor: '#FFFFFF',
            },
        },
        web: {
            favicon: './assets/favicon.png',
            bundler: 'metro',
        },
        plugins: [
            'expo-router',
            ['expo-secure-store', { configureAndroidBackup: false }],
            './plugins/withAndroidChartWidgetBackup',
            'expo-notifications',
            'expo-web-browser',
            [
                'expo-splash-screen',
                {
                    image: './assets/splash-icon.png',
                    imageWidth: 120,
                    resizeMode: 'contain',
                    backgroundColor: '#F6F6F3',
                    dark: {
                        image: './assets/splash-icon-dark.png',
                        backgroundColor: '#1D1F27',
                    },
                },
            ],
            'expo-font',
            [
                'expo-image-picker',
                {
                    photosPermission: 'Hoggium opens your photo library so you can attach images to Hoggium AI chats.',
                    // The composer attaches from the library only.
                    cameraPermission: false,
                    microphonePermission: false,
                },
            ],
            ['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: true }],
            ['./plugins/withAndroidLoopbackNetworking', { allowLoopback: variant !== 'production' }],
            './plugins/withAndroidAdaptiveIconInsets',
            './plugins/withAndroidNotificationIntents',
            ['./plugins/withAndroidDisplayName', { name }],
            '@bacons/apple-targets',
        ],
        updates: {
            enabled: false,
            checkAutomatically: 'NEVER',
        },
        runtimeVersion: {
            policy: 'appVersion',
        },
        extra: {
            router: {},
            appVariant: variant,
        },
    }
}

type CollectionPurpose = 'AppFunctionality' | 'Analytics'

function collected(
    type: string,
    purposes: CollectionPurpose[]
): {
    NSPrivacyCollectedDataType: string
    NSPrivacyCollectedDataTypeLinked: boolean
    NSPrivacyCollectedDataTypeTracking: boolean
    NSPrivacyCollectedDataTypePurposes: string[]
} {
    return {
        NSPrivacyCollectedDataType: type,
        NSPrivacyCollectedDataTypeLinked: true,
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: purposes.map((purpose) => `NSPrivacyCollectedDataTypePurpose${purpose}`),
    }
}

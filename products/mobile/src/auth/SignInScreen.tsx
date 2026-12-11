import { useLocalSearchParams, useRouter } from 'expo-router'
import { type ReactElement, useState } from 'react'
import { ActivityIndicator, ScrollView, Text, View } from 'react-native'

import { useDemoMode } from '@/demo/demoMode'
import { currentDefaultPageHref } from '@/features/settings/defaultPageStore'
import { track } from '@/lib/analytics'
import { toError } from '@/lib/errors'
import { useAsyncAction } from '@/lib/useAsyncAction'
import { EnvironmentRibbon } from '@/ui/EnvironmentRibbon'
import { HoggiumLogo } from '@/ui/icons/HoggiumLogo'
import { Pressable44 } from '@/ui/Pressable44'
import { createStyles, useColors } from '@/ui/theme'
import { layout, radii, type } from '@/ui/tokens'
import { bottomOffset, useScreenInsets } from '@/ui/useScreenInsets'

import { useAuthStore } from './authStore'
import { OAuthError } from './oauth'
import { DEFAULT_CUSTOM_CLIENT_ID, defaultInstanceHost, validateHost } from './regions'
import { SignInField } from './SignInField'
import { signInFailureReason } from './signInErrors'
import { safeSignInReturnHref } from './signInReturn'

export function SignInScreen(): ReactElement {
    const styles = useStyles()
    const colors = useColors()
    const insets = useScreenInsets()
    const router = useRouter()
    const { next } = useLocalSearchParams<{ next?: string | string[] }>()
    const returnTo = safeSignInReturnHref(Array.isArray(next) ? next[0] : next)
    const [viewportHeight, setViewportHeight] = useState(0)
    const [mainHeight, setMainHeight] = useState(0)
    const [legalHeight, setLegalHeight] = useState(0)
    const bottomPadding = bottomOffset(insets, 38)
    const freeHeight = viewportHeight - insets.top - bottomPadding - mainHeight
    const topPadding = Math.max(24, Math.min(freeHeight / 2, freeHeight - legalHeight))
    const signIn = useAuthStore((state) => state.signIn)
    const signedOutReason = useAuthStore((state) => state.signedOutReason)
    const setDemo = useDemoMode((state) => state.setEnabled)
    const [instanceHost, setInstanceHost] = useState(() => {
        const { host } = useAuthStore.getState()
        return host ?? defaultInstanceHost()
    })
    const [clientId, setClientId] = useState(() => {
        const { clientId: lastClientId } = useAuthStore.getState()
        return lastClientId || DEFAULT_CUSTOM_CLIENT_ID
    })
    const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null)

    const hostCheck = validateHost(instanceHost)
    const formHost = hostCheck.ok ? hostCheck.host : null

    const submit = useAsyncAction(async () => {
        setError(null)
        const method = 'oauth'
        track('mobile_sign_in_started', { method, region: 'custom', after_expiry: signedOutReason === 'expired' })
        try {
            await signIn(instanceHost, clientId)
            if (useDemoMode.getState().enabled) {
                track('mobile_demo_ended', { from: 'sign_in' })
            }
            setDemo(false)
            router.replace(returnTo ?? currentDefaultPageHref())
        } catch (caught) {
            // Retrying cannot help when this platform has no OAuth sign-in.
            const retryable = !(caught instanceof OAuthError && caught.kind === 'unsupported')
            track('mobile_sign_in_failed', {
                method,
                region: 'custom',
                reason: signInFailureReason(caught, method),
                retryable,
            })
            setError({ message: toError(caught).message, retryable })
        }
    })

    const tryDemo = (): void => {
        track('mobile_demo_started', { from: 'sign_in' })
        setDemo(true)
        router.replace(currentDefaultPageHref())
    }

    return (
        <ScrollView
            style={styles.screen}
            contentContainerStyle={[
                styles.content,
                { paddingTop: insets.top + topPadding, paddingBottom: bottomPadding },
            ]}
            onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            testID="sign-in-screen"
        >
            <View style={styles.main} onLayout={(event) => setMainHeight(event.nativeEvent.layout.height)}>
                <EnvironmentRibbon host={formHost} style={styles.ribbon} />
                <View style={styles.brand}>
                    <HoggiumLogo height={28} />
                </View>
                <View style={styles.card}>
                    <View style={styles.titleRow}>
                        <Text style={styles.title}>Log in to </Text>
                        <Text style={[styles.title, styles.titleChip]}>Hoggium</Text>
                    </View>
                    <Text style={styles.sub}>Connect to your Hoggium instance.</Text>
                    <View style={styles.form}>
                        <SignInField
                            label="Instance URL"
                            value={instanceHost}
                            onChangeText={setInstanceHost}
                            placeholder="https://hoggium.example.com"
                            keyboardType="url"
                            editable={!submit.pending}
                            testID="sign-in-host"
                        />
                        <SignInField
                            label="Client ID"
                            value={clientId}
                            onChangeText={setClientId}
                            placeholder="OAuth client ID"
                            hint="The OAuth client ID registered on this Hoggium instance."
                            editable={!submit.pending}
                            testID="sign-in-client-id"
                        />
                        {signedOutReason === 'expired' && !error ? (
                            <Text style={styles.notice} testID="sign-in-expired">
                                Your session ended. Log in again to continue.
                            </Text>
                        ) : null}
                        {error ? (
                            <View style={styles.errorBox} testID="sign-in-error">
                                <Text style={styles.errorText}>{error.message}</Text>
                                {error.retryable ? (
                                    <Pressable44
                                        onPress={() => void submit.run()}
                                        disabled={submit.pending}
                                        pressedBackground={colors.sunken}
                                        style={styles.retry}
                                        testID="sign-in-retry"
                                    >
                                        <Text style={styles.retryText}>Try again</Text>
                                    </Pressable44>
                                ) : null}
                            </View>
                        ) : null}
                    </View>
                    <View style={[styles.primary, submit.pending && styles.primaryPending]}>
                        <Pressable44
                            onPress={() => void submit.run()}
                            disabled={submit.pending}
                            accessibilityState={{ busy: submit.pending, disabled: submit.pending }}
                            pressedBackground={colors.accentHover}
                            style={styles.primaryPressable}
                            testID="sign-in"
                        >
                            {submit.pending ? (
                                <ActivityIndicator color={colors.onAccent} />
                            ) : (
                                <Text style={styles.primaryText}>Log in</Text>
                            )}
                        </Pressable44>
                    </View>
                    <View style={styles.divider} />
                    <Pressable44
                        onPress={tryDemo}
                        disabled={submit.pending}
                        pressedBackground={colors.sunken}
                        style={styles.secondary}
                        testID="try-demo"
                    >
                        <Text style={styles.secondaryText}>Try the demo</Text>
                    </Pressable44>
                </View>
            </View>
            <View style={styles.legal} onLayout={(event) => setLegalHeight(event.nativeEvent.layout.height)} />
        </ScrollView>
    )
}

const useStyles = createStyles(({ colors }) => ({
    screen: {
        flex: 1,
        backgroundColor: colors.background,
    },
    content: {
        flexGrow: 1,
        paddingHorizontal: layout.detailGutter,
    },
    main: {
        width: '100%',
        maxWidth: 600,
        alignSelf: 'center',
    },
    ribbon: {
        alignSelf: 'center',
        marginBottom: 24,
    },
    brand: {
        alignItems: 'center',
        marginBottom: 28,
    },
    card: {
        backgroundColor: colors.surface,
        borderRadius: radii.softCard,
        borderWidth: 1,
        borderColor: colors.hairline,
        padding: 24,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        ...type.headline,
        color: colors.ink,
    },
    titleChip: {
        color: colors.blue,
        backgroundColor: colors.blueHighlight,
        borderRadius: radii.markSmall,
        paddingHorizontal: 6,
        overflow: 'hidden',
    },
    sub: {
        ...type.body,
        color: colors.muted,
        textAlign: 'center',
        marginTop: 6,
    },
    form: {
        marginTop: 28,
        gap: 16,
    },
    notice: {
        ...type.metaSmall,
        color: colors.muted,
        paddingHorizontal: 4,
    },
    errorBox: {
        gap: 10,
        alignItems: 'flex-start',
        padding: 12,
        borderRadius: radii.card,
        backgroundColor: colors.sunken,
    },
    errorText: {
        ...type.metaSmall,
        color: colors.ink,
    },
    retry: {
        height: 36,
        paddingHorizontal: 14,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    retryText: {
        ...type.buttonSmall,
        color: colors.ink,
    },
    primary: {
        marginTop: 20,
        height: 52,
        borderRadius: radii.card,
        backgroundColor: colors.accent,
        overflow: 'hidden',
    },
    primaryPending: {
        opacity: 0.8,
    },
    primaryPressable: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    primaryText: {
        ...type.button,
        color: colors.onAccent,
    },
    divider: {
        marginVertical: 20,
        borderTopWidth: 1,
        borderStyle: 'dashed',
        borderColor: colors.border,
    },
    secondary: {
        height: 48,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    secondaryText: {
        ...type.button,
        color: colors.ink,
    },
    legal: {
        marginTop: 'auto',
        paddingTop: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
    },
}))

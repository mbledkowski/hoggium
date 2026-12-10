import type { ReactElement } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'

import { BottomSheet } from '@/ui/BottomSheet'
import { Eyebrow } from '@/ui/Eyebrow'
import { Pressable44 } from '@/ui/Pressable44'
import { createStyles, useColors } from '@/ui/theme'
import { radii, type } from '@/ui/tokens'

interface AiConsentSheetProps {
    visible: boolean
    pending?: boolean
    onContinue: () => void
    /** Also runs when the sheet is dragged down or the scrim is tapped. */
    onNotNow: () => void
}

/** The shared disclosure for chat, task handoff and replay summarization. */
export function AiConsentSheet({
    visible,
    pending = false,
    onContinue,
    onNotNow,
}: AiConsentSheetProps): ReactElement {
    const colors = useColors()
    const styles = useStyles()
    return (
        <BottomSheet visible={visible} onClose={onNotNow} accessibilityLabel="Hoggium AI" testID="chat-ai-consent">
            <View style={styles.content}>
                <Text style={styles.title} accessibilityRole="header">
                    Before you use Hoggium AI
                </Text>
                <View style={styles.section}>
                    <Eyebrow>What is sent</Eyebrow>
                    <Text style={styles.body}>
                        Your messages, attached reports, files and photos, selected session recordings, and project data
                        used by the agent. The data sent depends on the action you choose.
                    </Text>
                </View>
                <View style={styles.section}>
                    <Eyebrow>Where it goes</Eyebrow>
                    <Text style={styles.body}>
                        Your Hoggium instance, which uses the model providers configured for your organization to
                        process it.
                    </Text>
                </View>
                <View style={styles.actions}>
                    <Pressable44
                        onPress={onNotNow}
                        pressedBackground={colors.sunken}
                        style={[styles.button, styles.secondary]}
                        testID="chat-ai-consent-not-now"
                    >
                        <Text style={styles.secondaryText}>Not now</Text>
                    </Pressable44>
                    <Pressable44
                        onPress={onContinue}
                        pressedBackground={colors.inkHover}
                        style={[styles.button, styles.primary]}
                        testID="chat-ai-consent-continue"
                        disabled={pending}
                        accessibilityState={{ disabled: pending, busy: pending }}
                    >
                        {pending ? (
                            <ActivityIndicator color={colors.onInk} />
                        ) : (
                            <Text style={styles.primaryText}>Continue</Text>
                        )}
                    </Pressable44>
                </View>
            </View>
        </BottomSheet>
    )
}

const useStyles = createStyles(({ colors }) => ({
    content: {
        paddingTop: 16,
        gap: 16,
    },
    title: {
        ...type.sheetTitle,
        color: colors.ink,
    },
    section: {
        gap: 6,
    },
    body: {
        ...type.bodySmall,
        color: colors.muted,
    },
    actions: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 4,
    },
    button: {
        flex: 1,
        height: 48,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
    },
    primary: {
        backgroundColor: colors.ink,
    },
    primaryText: {
        ...type.button,
        color: colors.onInk,
    },
    secondary: {
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    secondaryText: {
        ...type.button,
        color: colors.ink,
    },
}))

import { useValues } from 'kea'

import { ProfilePicture } from '@posthog/lemon-ui'
import { Text } from '@hoggium/quill'

import { userLogic } from 'scenes/userLogic'

export function ProfilePictureSettings(): JSX.Element {
    const { user } = useValues(userLogic)

    return (
        <div className="flex items-center gap-4">
            <ProfilePicture user={user} size="xxl" />
            <div className="flex min-w-0 flex-col gap-2">
                <Text size="xs" variant="muted" render={<p className="m-0" />}>
                    Your profile picture is your initials. It is generated locally and never fetched from another
                    service.
                </Text>
            </div>
        </div>
    )
}

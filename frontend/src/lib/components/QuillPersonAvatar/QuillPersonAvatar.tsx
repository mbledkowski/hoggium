import { IconLogomark } from '@posthog/icons'
import { Avatar, AvatarFallback } from '@hoggium/quill'


interface QuillPersonAvatarProps {
    name: string
    email?: string
    size?: 'xs' | 'sm' | 'default'
    /** Hoggium itself, or an agent acting as the user, rather than a person. */
    system?: boolean
}

export function QuillPersonAvatar({ name, email, size = 'sm', system }: QuillPersonAvatarProps): JSX.Element {
    if (system) {
        return (
            <Avatar size={size}>
                <AvatarFallback>
                    <IconLogomark />
                </AvatarFallback>
            </Avatar>
        )
    }
    return (
        <Avatar size={size} className="ph-no-capture">
            <AvatarFallback>{(name || email || '?').charAt(0).toUpperCase()}</AvatarFallback>
        </Avatar>
    )
}

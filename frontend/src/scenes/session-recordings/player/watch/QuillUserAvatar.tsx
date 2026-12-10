import { Avatar, AvatarFallback } from '@hoggium/quill'

import { cn } from 'lib/utils/css-classes'

export interface AvatarUser {
    email?: string | null
    first_name?: string | null
    last_name?: string | null
}

function initials(user: AvatarUser): string {
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim()
    const source = name || user.email || '?'
    return source
        .split(/[\s@._-]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('')
}

/** A person's initials, for comment and viewer lists. */
export function QuillUserAvatar({
    user,
    size = 'sm',
    className,
}: {
    user: AvatarUser | null | undefined
    size?: 'xs' | 'sm' | 'default'
    className?: string
}): JSX.Element {
    return (
        <Avatar size={size} className={cn('ph-no-capture', className)}>
            <AvatarFallback>{user ? initials(user) : '?'}</AvatarFallback>
        </Avatar>
    )
}

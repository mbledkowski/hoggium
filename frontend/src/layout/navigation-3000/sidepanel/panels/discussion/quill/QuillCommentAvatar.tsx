import { Avatar, AvatarFallback } from '@hoggium/quill'

import { getCommentAuthorName } from 'lib/components/Comments/commentUtils'

import { CommentType } from '~/types'

export function QuillCommentAvatar({ comment, size }: { comment: CommentType; size: 'default' | 'xs' }): JSX.Element {
    return (
        <Avatar size={size}>
            <AvatarFallback>{getCommentAuthorName(comment).slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
    )
}

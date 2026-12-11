import React from 'react'

import { fullName } from 'lib/utils/strings'

import { IconRobot } from '../icons'
import { Lettermark, LettermarkColor } from '../Lettermark/Lettermark'
import type { ProfilePictureProps } from './ProfilePicture'
import { ProfilePictureFrame } from './ProfilePictureFrame'

export interface UserProfilePictureProps extends ProfilePictureProps {
    /** The signed-in user's email. A picture of that user is named "you". */
    currentUserEmail?: string
}

export const UserProfilePicture = React.forwardRef<HTMLSpanElement, UserProfilePictureProps>(
    function UserProfilePicture(
        { user, name, size, showName, className, index, type = 'person', currentUserEmail },
        ref
    ) {
        let email = user?.email

        if (user) {
            name = fullName(user)
            email = user.email
        }

        const combinedNameAndEmail = name && email ? `${name} <${email}>` : name || email

        return (
            <ProfilePictureFrame
                ref={ref}
                size={size}
                showName={showName}
                className={className}
                type={type}
                nameAndEmail={combinedNameAndEmail}
                displayName={
                    currentUserEmail && currentUserEmail === email ? 'you' : name || email || 'an unknown user'
                }
            >
                {type === 'bot' ? (
                    <IconRobot className="p-0.5" />
                ) : (
                    <Lettermark
                        name={combinedNameAndEmail}
                        index={index}
                        rounded
                        color={type === 'system' ? LettermarkColor.Gray : undefined}
                    />
                )}
            </ProfilePictureFrame>
        )
    }
)

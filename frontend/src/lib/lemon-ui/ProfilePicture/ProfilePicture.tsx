import './ProfilePicture.scss'

import clsx from 'clsx'
import { useValues } from 'kea'
import React, { Suspense, lazy } from 'react'

import { useQuillSurface } from 'lib/ui/QuillSurface/quillSurfaceContext'
import { retryImport } from 'lib/utils/retryImport'
import { fullName } from 'lib/utils/strings'
import { userLogic } from 'scenes/userLogic'

import { HedgehogConfig, MinimalHedgehogConfig, UserBasicType } from '~/types'

import { IconRobot } from '../icons'
import { Lettermark, LettermarkColor } from '../Lettermark/Lettermark'

// This file ships on every logged-in page, and quill must load only where a page turns it on.
const QuillProfilePicture = lazy(() =>
    retryImport(() => import('./QuillProfilePicture')).then((m) => ({ default: m.QuillProfilePicture }))
)

export interface ProfilePictureProps {
    user?:
        | (Pick<Partial<UserBasicType>, 'first_name' | 'email' | 'last_name'> & {
              hedgehog_config?: MinimalHedgehogConfig | HedgehogConfig
          })
        | null
    name?: string
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl'
    showName?: boolean
    className?: string
    title?: string
    index?: number
    type?: 'person' | 'bot' | 'system'
}

export const ProfilePicture = React.forwardRef<HTMLSpanElement, ProfilePictureProps>(function ProfilePicture(
    { user, name, size = 'lg', showName, className, index, type = 'person' },
    ref
) {
    const { user: currentUser } = useValues(userLogic)
    const quillSurface = useQuillSurface()

    let email = user?.email

    if (user) {
        name = fullName(user)
        email = user.email
    }

    const combinedNameAndEmail = name && email ? `${name} <${email}>` : name || email
    const displayName = currentUser?.email === email ? 'you' : name || email || 'an unknown user'

    if (quillSurface) {
        return (
            <Suspense fallback={null}>
                <QuillProfilePicture
                    ref={ref}
                    nameAndEmail={combinedNameAndEmail}
                    size={size}
                    type={type}
                    className={className}
                    displayName={showName ? displayName : undefined}
                />
            </Suspense>
        )
    }

    const pictureComponent = (
        <span className={clsx('ProfilePicture ph-no-capture', size, className)} ref={ref}>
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
        </span>
    )

    return !showName ? (
        pictureComponent
    ) : (
        <div className="profile-package" title={combinedNameAndEmail}>
            {pictureComponent}
            <span className="ph-no-capture profile-name">{displayName}</span>
        </div>
    )
})

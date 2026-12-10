import { useDocumentTheme } from '@modelcontextprotocol/ext-apps/react'
import type { ReactElement } from 'react'

export function PostHogLogo({ size = 16 }: { size?: number }): ReactElement {
    const theme = useDocumentTheme()

    if (theme === 'dark') {
        return (
            <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
                <g fill="#ffffff">
                    <path d="M60 13q4-4 8 0l11 11q4 4 0 8L68 43q-4 4-8 0L49 32q-4-4 0-8Z" />
                    <path
                        id="hm-ga"
                        d="M14 19a10 10 0 0 1 14 0l27.5 27.5q2 2 0 4l-10 10q-2 2-4 0L14 33a10 10 0 0 1 0-14m-1 32a9 9 0 0 1 13 0l12.5 12.5q2 2 0 4l-9 9q-2 2-4 0L13 64a9 9 0 0 1 0-13m-2 28a7 7 0 0 1 10 0l1 1q2 2 0 4l-6 6q-2 2-4 0l-1-1a7 7 0 0 1 0-10"
                    />
                    <use href="#hm-ga" transform="matrix(-1 0 0 1 128 0)" />
                    <path
                        fillRule="evenodd"
                        d="M59 56q5-5 10 0l42 42c7 7 2 14-7 14H24c-9 0-14-7-7-14zm-9 28a6 6 0 1 0-12 0 6 6 0 1 0 12 0m40 0a6 6 0 1 0-12 0 6 6 0 1 0 12 0M60 95h8c3.5 0 5.2 3.2 2.8 5.6l-4 4.1q-2.8 2.8-5.6 0l-4-4.1c-2.4-2.4-.7-5.6 2.8-5.6"
                    />
                </g>
            </svg>
        )
    }

    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
            <defs>
                <path id="hm-cb" d="M14 19a10 10 0 0 1 14 0l27.5 27.5q2 2 0 4l-10 10q-2 2-4 0L14 33a10 10 0 0 1 0-14" />
                <path id="hm-cc" d="M13 51a9 9 0 0 1 13 0l12.5 12.5q2 2 0 4l-9 9q-2 2-4 0L13 64a9 9 0 0 1 0-13" />
                <path id="hm-cd" d="M11 79a7 7 0 0 1 10 0l1 1q2 2 0 4l-6 6q-2 2-4 0l-1-1a7 7 0 0 1 0-10" />
                <clipPath id="hm-ca">
                    <path d="M60 13q4-4 8 0l11 11q4 4 0 8L68 43q-4 4-8 0L49 32q-4-4 0-8Z" />
                </clipPath>
            </defs>
            <g fill="#181818">
                <g clipPath="url(#hm-ca)">
                    <g transform="rotate(180 64 28)">
                        <path fill="#000" d="M44 8h40v40H44z" />
                        <path fill="#784f17" d="m44 35.5 20-20 20 20V48H44Z" />
                        <path fill="#5bcefa" d="m44 39 20-20 20 20v9H44Z" />
                        <path fill="#f5a9b8" d="m44 42.5 20-20 20 20V48H44Z" />
                        <path fill="#fff" d="m44 46 20-20 20 20v2H44Z" />
                        <path fill="#ffd800" d="M45.5 48 64 29.5 82.5 48Z" />
                        <circle cx="64" cy="38" r="4.15" fill="none" stroke="#7902aa" strokeWidth="2" />
                    </g>
                </g>
                <use fill="#edb914" href="#hm-cb" />
                <use fill="#f0781c" href="#hm-cc" />
                <use fill="#e6313a" href="#hm-cd" />
                <g transform="matrix(-1 0 0 1 128 0)">
                    <use fill="#168a53" href="#hm-cb" />
                    <use fill="#2368ce" href="#hm-cc" />
                    <use fill="#803cb0" href="#hm-cd" />
                </g>
                <path
                    fillRule="evenodd"
                    d="M59 56q5-5 10 0l42 42c7 7 2 14-7 14H24c-9 0-14-7-7-14zm-9 28a6 6 0 1 0-12 0 6 6 0 1 0 12 0m40 0a6 6 0 1 0-12 0 6 6 0 1 0 12 0M60 95h8c3.5 0 5.2 3.2 2.8 5.6l-4 4.1q-2.8 2.8-5.6 0l-4-4.1c-2.4-2.4-.7-5.6 2.8-5.6"
                />
            </g>
        </svg>
    )
}

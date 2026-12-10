import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@hoggium/quill'

const STEP_HEADING_LEVEL = 2

export interface TranscriptStepProps {
    number: number
    title: string
    description: React.ReactNode
    children: React.ReactNode
}

/** One numbered step of the request: choose the agent, get the transcript, upload it. */
export function TranscriptStep({ number, title, description, children }: TranscriptStepProps): JSX.Element {
    return (
        <Card>
            <CardHeader>
                <CardTitle role="heading" aria-level={STEP_HEADING_LEVEL} className="flex items-center gap-2">
                    <span
                        className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground"
                        aria-hidden
                    >
                        {number}
                    </span>
                    <span>{title}</span>
                </CardTitle>
                <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">{children}</CardContent>
        </Card>
    )
}

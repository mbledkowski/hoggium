import type { ReactNode } from 'react'

/** The title and lead every setup step opens with. */
export function SetupStepHero({ title, lead }: { title: ReactNode; lead?: ReactNode }): JSX.Element {
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <h2 className="m-0 text-2xl font-semibold">{title}</h2>
            {lead ? <p className="m-0 text-sm text-secondary">{lead}</p> : null}
        </div>
    )
}

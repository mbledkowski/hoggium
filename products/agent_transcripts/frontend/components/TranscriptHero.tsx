import { Heading } from '@hoggium/quill'

export interface TranscriptHeroProps {
    title: React.ReactNode
    children?: React.ReactNode
    'data-attr': string
}

/** The top of the transcript page: the page heading and a few lines about where things stand. */
export function TranscriptHero({ title, children, 'data-attr': dataAttr }: TranscriptHeroProps): JSX.Element {
    return (
        <section className="flex flex-col items-center gap-3 text-center" data-attr={dataAttr}>
            <Heading size="2xl" render={<h1 className="m-0 text-balance" />}>
                {title}
            </Heading>
            {children && <div className="flex max-w-lg flex-col items-center gap-2 text-pretty">{children}</div>}
        </section>
    )
}

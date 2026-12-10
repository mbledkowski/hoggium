import './PieLoading.css'

import { Skeleton } from '@hoggium/quill'

export function PieLoading(): JSX.Element {
    return (
        <div className="PieLoading" aria-busy="true">
            <Skeleton className="PieLoading__disc" />
        </div>
    )
}

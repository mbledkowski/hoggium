import { useActions, useValues } from 'kea'
import { useEffect } from 'react'

import { IconFlag } from '@posthog/icons'
import { LemonBanner } from '@posthog/lemon-ui'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { experimentLogic } from '~/scenes/experiments/experimentLogic'
import { createPostHogWidgetNode } from '~/scenes/notebooks/Nodes/NodeWrapper'
import { getNotebookWidgetDefaultView } from '~/scenes/notebooks/notebookWidgetCatalog'
import { type NotebookNodeProps, NotebookNodeType } from '~/scenes/notebooks/types'
import { urls } from '~/scenes/urls'

import { NotebookExperimentComponent } from 'products/experiments/frontend/components/notebook'
import {
    EXPERIMENT_NOTEBOOK_WIDGET_VIEWS,
    ExperimentNotebookWidgetAttributes,
} from 'products/experiments/frontend/components/notebook/experimentNotebookWidgetViews'
import { getExperimentStatus } from 'products/experiments/frontend/experimentStatus'
import {
    getExperimentStatusColor,
    getExperimentStatusLabel,
} from 'products/experiments/frontend/scenes/experimentsLogic'

import { buildFlagContent } from './NotebookNodeFlag'
import { notebookNodeLogic } from './notebookNodeLogic'

function ExperimentNotebookToolbarAvailable({
    attributes,
}: NotebookNodeProps<ExperimentNotebookWidgetAttributes>): null {
    const { experiment } = useValues(experimentLogic({ experimentId: attributes.id }))
    const { nextNode } = useValues(notebookNodeLogic)
    const { insertAfter, setActions, setTitlePlaceholder, setTitleStatus } = useActions(notebookNodeLogic)
    const featureFlagId = experiment?.feature_flag?.id

    useEffect(() => {
        setTitlePlaceholder(experiment?.name || 'Experiment')
        const status = experiment ? getExperimentStatus(experiment) : null
        setTitleStatus(
            status
                ? {
                      label: getExperimentStatusLabel(status),
                      type: getExperimentStatusColor(status),
                  }
                : null
        )
        setActions(
            featureFlagId
                ? [
                      {
                          text: 'View feature flag',
                          icon: <IconFlag />,
                          onClick: () => {
                              if (nextNode?.type.name !== NotebookNodeType.FeatureFlag) {
                                  insertAfter(buildFlagContent(featureFlagId))
                              }
                          },
                      },
                  ]
                : []
        )
    }, [experiment, featureFlagId, insertAfter, nextNode?.type.name, setActions, setTitlePlaceholder, setTitleStatus])

    return null
}

/** Keeps `experimentLogic` unmounted while the experiments product cannot run on this installation. */
function ExperimentNotebookToolbar(props: NotebookNodeProps<ExperimentNotebookWidgetAttributes>): JSX.Element | null {
    const unavailableReason = useValues(preflightLogic).proprietaryFeaturesDisabledReason
    const { setActions, setTitlePlaceholder, setTitleStatus } = useActions(notebookNodeLogic)

    useEffect(() => {
        if (unavailableReason) {
            setTitlePlaceholder('Experiment')
            setTitleStatus(null)
            setActions([])
        }
    }, [setActions, setTitlePlaceholder, setTitleStatus, unavailableReason])

    return unavailableReason ? null : <ExperimentNotebookToolbarAvailable {...props} />
}

const Component = ({ attributes }: NotebookNodeProps<ExperimentNotebookWidgetAttributes>): JSX.Element => {
    const { id } = attributes
    const { expanded } = useValues(notebookNodeLogic)
    const unavailableReason = useValues(preflightLogic).proprietaryFeaturesDisabledReason

    if (unavailableReason) {
        return (
            <div className="p-2">
                <LemonBanner type="warning">{unavailableReason}</LemonBanner>
            </div>
        )
    }

    return <NotebookExperimentComponent id={id} expanded={expanded} />
}

export const NotebookNodeExperiment = createPostHogWidgetNode<ExperimentNotebookWidgetAttributes>({
    nodeType: NotebookNodeType.Experiment,
    titlePlaceholder: 'Experiment',
    editableTitle: false,
    Component,
    ToolbarComponent: ExperimentNotebookToolbar,
    heightEstimate: '3rem',
    // Hides the "Open experiment" menu links while the experiments product cannot run on this installation.
    href: (attrs) => (preflightLogic.values.proprietaryFeaturesDisabledReason ? undefined : urls.experiment(attrs.id)),
    resizeable: false,
    attributes: {
        id: {},
        view: {},
    },
    defaultView: getNotebookWidgetDefaultView('Experiment'),
    views: EXPERIMENT_NOTEBOOK_WIDGET_VIEWS,
})

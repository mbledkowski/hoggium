"""Evaluation-level clustering for AI observability.

Two-stage pipeline:
  Stage A (hourly): sample $ai_evaluation events per ClusteringJob, compose a short
  text representation, and enqueue embeddings via the shared document_embeddings Kafka topic.

  Stage B (daily): per ClusteringJob, fetch accumulated embeddings, cluster (HDBSCAN),
  label, compute operational + evaluation-specific aggregates, and emit $ai_evaluation_clusters events.
"""

from django.conf import settings

from posthog.temporal.ai_observability.evaluation_clustering.activities import (
    compute_evaluation_cluster_aggregates_activity,
    emit_evaluation_cluster_events_activity,
    fetch_evaluation_metadata_activity,
    generate_evaluation_cluster_labels_activity,
    perform_evaluation_clustering_compute_activity,
)

__all__ = [
    # Stage B activities
    "perform_evaluation_clustering_compute_activity",
    "fetch_evaluation_metadata_activity",
    "generate_evaluation_cluster_labels_activity",
    "compute_evaluation_cluster_aggregates_activity",
    "emit_evaluation_cluster_events_activity",
]

# Stage A embeds through ee.hogai.llm_traces_summaries, and the workflow module defines Stage B in the
# same file as the Stage A workflow, so both workflows, the coordinators and the sampler only import
# with the enterprise package.
if settings.EE_AVAILABLE:
    from posthog.temporal.ai_observability.evaluation_clustering.coordinator import (
        AIObservabilityEvaluationClusteringCoordinatorWorkflow,
        AIObservabilityEvaluationSamplerCoordinatorWorkflow,
    )
    from posthog.temporal.ai_observability.evaluation_clustering.sampling import sample_and_embed_for_job_activity
    from posthog.temporal.ai_observability.evaluation_clustering.workflow import (
        AIObservabilityEvaluationClusteringWorkflow,
        AIObservabilityEvaluationSamplerWorkflow,
    )

    __all__ += [
        # Workflows
        "AIObservabilityEvaluationSamplerCoordinatorWorkflow",
        "AIObservabilityEvaluationSamplerWorkflow",
        "AIObservabilityEvaluationClusteringCoordinatorWorkflow",
        "AIObservabilityEvaluationClusteringWorkflow",
        # Stage A activity
        "sample_and_embed_for_job_activity",
    ]

from posthog.api.routing import RouterRegistry

from products.experiments.backend.presentation.saved_metrics import ExperimentSavedMetricViewSet
from products.experiments.backend.presentation.views import EnterpriseExperimentsViewSet
from products.experiments.backend.presentation.web_experiments import WebExperimentViewSet, web_experiments

# posthog-js calls `web_experiments` at `api/web_experiments`, which is outside the `api/experiments/`
# mount that `api_urlpatterns` gets. So `posthog/urls.py` keeps that path. It imports the view from here
# because core loads `backend.routes` by name, while `backend.presentation.web_experiments` is internal.
__all__ = ["register_routes", "web_experiments"]


def register_routes(routers: RouterRegistry) -> None:
    routers.projects.register(r"web_experiments", WebExperimentViewSet, "web_experiments", ["project_id"])
    routers.projects.register(r"experiments", EnterpriseExperimentsViewSet, "project_experiments", ["project_id"])
    routers.projects.register(
        r"experiment_saved_metrics", ExperimentSavedMetricViewSet, "project_experiment_saved_metrics", ["project_id"]
    )

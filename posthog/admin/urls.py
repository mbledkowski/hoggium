from django.contrib import admin
from django.urls import path, re_path
from django.views.generic import RedirectView

from posthog.admin import register_all_admin
from posthog.admin.console.urls import urlpatterns as console_urlpatterns

register_all_admin()

urlpatterns = [
    path("admin", RedirectView.as_view(pattern_name="admin:index", query_string=True)),
    *console_urlpatterns,
    re_path(
        r"^admin/posthog/duckgresserver/(?P<suffix>.*)$",
        RedirectView.as_view(url="/admin/managed_warehouse/duckgresserver/%(suffix)s", query_string=True),
    ),
    path("admin/", admin.site.urls),
]

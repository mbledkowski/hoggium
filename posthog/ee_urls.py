from django.urls import URLPattern, URLResolver

# Hoggium ships no enterprise package, so there are no enterprise URL patterns to append.
ee_urlpatterns: list[URLPattern | URLResolver] = []

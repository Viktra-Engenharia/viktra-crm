from django.urls import include, path

urlpatterns = [
    path("", include("apps.core.urls")),
    path("", include("apps.people.urls")),
    path("", include("apps.sites.urls")),
    path("", include("apps.sales.urls")),
    path("", include("apps.projects.urls")),
    path("", include("apps.money.urls")),
    path("", include("apps.work.urls")),
    path("", include("apps.goals.urls")),
]

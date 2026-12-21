from django.urls import path

from apps.sites import views

urlpatterns = [
    path("empreendimentos", views.sites, name="empreendimentos"),
    path("empreendimentos/linhas", views.sites_rows, name="empreendimentos_rows"),
    path("empreendimentos/novo", views.site_new, name="site_new"),
    path("empreendimentos/<int:pk>", views.site_edit, name="site_edit"),
    path("empreendimentos/<int:pk>/historico", views.site_history, name="site_history"),
    path("empreendimentos/<int:pk>/arquivar", views.site_archive, name="site_archive"),
    path("empreendimentos/<int:pk>/desarquivar", views.site_restore, name="site_restore"),
]

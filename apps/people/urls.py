from django.urls import path

from apps.people import views

urlpatterns = [
    path("leads", views.leads, name="leads"),
    path("leads/linhas", views.leads_rows, name="leads_rows"),
    path("leads/novo", views.lead_new, name="lead_new"),
    path("leads/<int:pk>", views.lead_edit, name="lead_edit"),
    path("leads/<int:pk>/virar-prospect", views.lead_convert, name="lead_convert"),
    path("leads/<int:pk>/historico", views.lead_history, name="lead_history"),
    path("leads/<int:pk>/arquivar", views.lead_archive, name="lead_archive"),
    path("leads/<int:pk>/desarquivar", views.lead_restore, name="lead_restore"),
]

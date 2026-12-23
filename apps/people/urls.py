from django.urls import path

from apps.people import prospect_page, prospect_views, views

urlpatterns = [
    path("leads", views.leads, name="leads"),
    path("leads/linhas", views.leads_rows, name="leads_rows"),
    path("leads/abas", views.leads_tabs, name="leads_tabs"),
    path("leads/novo", views.lead_new, name="lead_new"),
    path("leads/<int:pk>", views.lead_edit, name="lead_edit"),
    path("leads/<int:pk>/virar-prospect", views.lead_convert, name="lead_convert"),
    path("leads/<int:pk>/historico", views.lead_history, name="lead_history"),
    path("leads/<int:pk>/arquivar", views.lead_archive, name="lead_archive"),
    path("leads/<int:pk>/desarquivar", views.lead_restore, name="lead_restore"),
    path("prospects", prospect_views.prospects, name="prospects"),
    path("prospects/linhas", prospect_views.prospects_rows, name="prospects_rows"),
    path("prospects/novo", prospect_views.prospect_new, name="prospect_new"),
    path("prospects/<int:pk>", prospect_page.prospect, name="prospect"),
    path("prospects/<int:pk>/linhas", prospect_page.prospect_rows, name="prospect_rows"),
    path("prospects/<int:pk>/editar", prospect_views.prospect_edit, name="prospect_edit"),
    path("prospects/<int:pk>/historico", prospect_views.prospect_history, name="prospect_history"),
]

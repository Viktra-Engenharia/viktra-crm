from django.urls import path

from apps.sales import quote_views

urlpatterns = [
    path("orcamentos/<int:pk>", quote_views.quote_page, name="orcamento"),
    path("orcamentos/<int:pk>/linhas", quote_views.quote_rows, name="orcamento_linhas"),
    path("orcamentos/<int:pk>/editar", quote_views.quote_edit, name="quote_edit"),
    path("orcamentos/<int:pk>/drive", quote_views.quote_drive, name="quote_drive"),
    path("orcamentos/<int:pk>/estrategia", quote_views.quote_strategy, name="quote_strategy"),
    path("orcamentos/<int:pk>/congelar", quote_views.quote_freeze, name="quote_freeze"),
    path("orcamentos/<int:pk>/perder", quote_views.quote_lose, name="quote_lose"),
    path("orcamentos/<int:pk>/reabrir", quote_views.quote_reopen, name="quote_reopen"),
    path("orcamentos/<int:pk>/arquivar", quote_views.quote_archive, name="quote_archive"),
    path("orcamentos/<int:pk>/desarquivar", quote_views.quote_restore, name="quote_restore"),
    path("orcamentos/<int:pk>/checklist", quote_views.checklist_add, name="checklist_add"),
    path("orcamentos/checklist/item/<int:pk>", quote_views.checklist_mark, name="checklist_mark"),
    path("orcamentos/checklist/item/<int:pk>/retirar", quote_views.checklist_remove, name="checklist_remove"),
    path("orcamentos/checklist/lista/<str:service_type>", quote_views.checklist_template, name="checklist_template"),
]

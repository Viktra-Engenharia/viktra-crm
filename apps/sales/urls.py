from django.urls import path

from apps.sales import panel, quote_list, quote_views

urlpatterns = [
    path("painel/graficos", panel.charts, name="painel_graficos"),
    path("painel/kanban", panel.kanban, name="painel_kanban"),
    path("orcamentos", quote_list.quotes, name="orcamentos"),
    path("orcamentos/linhas", quote_list.quotes_rows, name="orcamentos_rows"),
    path("orcamentos/abas", quote_list.quotes_tabs, name="orcamentos_tabs"),
    path("orcamentos/novo", quote_list.quote_new, name="quote_new"),
    path("orcamentos/novo/locais", quote_list.quote_new_sites, name="quote_new_sites"),
    path("orcamentos/<int:pk>/mover", quote_list.quote_move, name="quote_move"),
    path("orcamentos/<int:pk>", quote_views.quote_page, name="orcamento"),
    path("orcamentos/<int:pk>/linhas", quote_views.quote_rows, name="orcamento_linhas"),
    path("orcamentos/<int:pk>/editar", quote_views.quote_edit, name="quote_edit"),
    path("orcamentos/<int:pk>/drive", quote_views.quote_drive, name="quote_drive"),
    path("orcamentos/<int:pk>/estrategia", quote_views.quote_strategy, name="quote_strategy"),
    path("orcamentos/<int:pk>/congelar", quote_views.quote_freeze, name="quote_freeze"),
    path("orcamentos/<int:pk>/perder", quote_views.quote_lose, name="quote_lose"),
    path("orcamentos/<int:pk>/reabrir", quote_views.quote_reopen, name="quote_reopen"),
    path("orcamentos/<int:pk>/contrato", quote_views.quote_contract, name="quote_contract"),
    path("orcamentos/<int:pk>/pagamento", quote_views.quote_plan, name="quote_plan"),
    path("orcamentos/<int:pk>/ganhar", quote_views.quote_win, name="quote_win"),
    path("orcamentos/<int:pk>/cancelar-venda", quote_views.quote_cancel_sale, name="quote_cancel_sale"),
    path("orcamentos/<int:pk>/arquivar", quote_views.quote_archive, name="quote_archive"),
    path("orcamentos/<int:pk>/desarquivar", quote_views.quote_restore, name="quote_restore"),
    path("orcamentos/<int:pk>/checklist", quote_views.checklist_add, name="checklist_add"),
    path("orcamentos/checklist/item/<int:pk>", quote_views.checklist_mark, name="checklist_mark"),
    path("orcamentos/checklist/item/<int:pk>/retirar", quote_views.checklist_remove, name="checklist_remove"),
    path("orcamentos/checklist/lista/<str:service_type>", quote_views.checklist_template, name="checklist_template"),
]

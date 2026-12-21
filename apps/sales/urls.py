from django.urls import path

from apps.sales import quote_list

urlpatterns = [
    path("orcamentos", quote_list.quotes, name="orcamentos"),
    path("orcamentos/linhas", quote_list.quotes_rows, name="orcamentos_rows"),
    path("orcamentos/abas", quote_list.quotes_tabs, name="orcamentos_tabs"),
    path("orcamentos/novo", quote_list.quote_new, name="quote_new"),
    path("orcamentos/novo/locais", quote_list.quote_new_sites, name="quote_new_sites"),
    path("orcamentos/<int:pk>/mover", quote_list.quote_move, name="quote_move"),
]

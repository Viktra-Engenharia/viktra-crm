from django.urls import path

from apps.goals import views

urlpatterns = [
    path("metas", views.metas, name="metas"),
    path("metas/linhas", views.metas_rows, name="metas_rows"),
    path("metas/minhas", views.my_goals, name="metas_minhas"),
    path("metas/nova", views.goal_new, name="goal_new"),
    path("metas/copiar", views.goal_copy, name="goal_copy"),
    path("metas/<int:pk>", views.goal_edit, name="goal_edit"),
    path("metas/<int:pk>/o-que-contou", views.goal_items, name="goal_items"),
    path("metas/<int:pk>/historico", views.goal_history, name="goal_history"),
    path("metas/<int:pk>/arquivar", views.goal_archive, name="goal_archive"),
    path("metas/<int:pk>/desarquivar", views.goal_restore, name="goal_restore"),
]

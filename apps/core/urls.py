from django.contrib.auth.views import LogoutView
from django.urls import path

from apps.core import views
from apps.sales import panel

urlpatterns = [
    path("", panel.home, name="home"),
    path("health", views.health, name="health"),
    path("entrar", views.SignInView.as_view(), name="login"),
    path("sair", LogoutView.as_view(), name="logout"),
    path("senha", views.password, name="password"),
    path("tarefas-pedindo-atencao", views.task_alerts, name="task_alerts"),
    path("equipe", views.team, name="team"),
    path("equipe/linhas", views.team_rows, name="team_rows"),
    path("equipe/nova", views.team_new, name="team_new"),
    path("equipe/<int:pk>", views.team_edit, name="team_edit"),
    path("equipe/<int:pk>/senha", views.team_reset, name="team_reset"),
    path("equipe/<int:pk>/acesso", views.team_access, name="team_access"),
    path("excluir/<str:kind>/<int:pk>", views.delete_record, name="delete_record"),
]

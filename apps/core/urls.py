from django.contrib.auth.views import LogoutView
from django.urls import path

from apps.core import views

urlpatterns = [
    path("", views.home, name="home"),
    path("health", views.health, name="health"),
    path("entrar", views.SignInView.as_view(), name="login"),
    path("sair", LogoutView.as_view(), name="logout"),
    path("senha", views.password, name="password"),
]

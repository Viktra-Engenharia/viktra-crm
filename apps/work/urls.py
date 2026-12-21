from django.urls import path

from apps.work import views

urlpatterns = [
    path("contatos/novo", views.contact_new, name="contact_new"),
    path("tarefas/nova", views.task_new, name="task_new"),
]

from django.urls import path

from apps.work import views

urlpatterns = [
    path("contatos/novo", views.contact_new, name="contact_new"),
    path("contatos/<int:pk>/editar", views.contact_edit, name="contact_edit"),
    path("tarefas/nova", views.task_new, name="task_new"),
    path("tarefas/<int:pk>/iniciar", views.task_start, name="task_start"),
    path("tarefas/<int:pk>/concluir", views.task_complete, name="task_complete"),
    path("tarefas/<int:pk>/vi", views.task_ack, name="task_ack"),
    path("tarefas/<int:pk>/editar", views.task_edit, name="task_edit"),
    path("tarefas/<int:pk>/passar", views.task_pass, name="task_pass"),
    path("tarefas/<int:pk>/reabrir", views.task_reopen, name="task_reopen"),
    path("tarefas/<int:pk>/arquivar", views.task_archive, name="task_archive"),
    path("hoje/retomar", views.today_follow_ups, name="hoje_retomar"),
    path("hoje/tarefas", views.today_tasks, name="hoje_tarefas"),
]

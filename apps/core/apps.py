from django.apps import AppConfig


class CoreConfig(AppConfig):
    name = "apps.core"

    def ready(self):
        from apps.core.live import watch_writes  # imports models, so only once they are loaded

        watch_writes()

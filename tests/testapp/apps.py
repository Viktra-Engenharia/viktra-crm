from django.apps import AppConfig


class TestAppConfig(AppConfig):
    """A model used only by the tests of the abstract bases in apps.core."""

    name = "tests.testapp"
    label = "testapp"

"""Settings for the test run. Refuses to touch any database that is not on this machine."""
from django.core.exceptions import ImproperlyConfigured

from config.settings import *  # noqa: F401,F403
from config.settings import DATABASES, LOCAL_HOSTS, STORAGES

if DATABASES["default"]["HOST"] not in LOCAL_HOSTS:
    raise ImproperlyConfigured(
        f"Tests only run against a local database, not {DATABASES['default']['HOST']}"
    )

ALLOWED_HOSTS = ["testserver"]
SECURE_SSL_REDIRECT = False
STORAGES = {**STORAGES, "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}}

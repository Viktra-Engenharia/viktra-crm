"""Settings for the test run. Refuses to touch any database that is not on this machine."""
from django.core.exceptions import ImproperlyConfigured

from config.settings import *  # noqa: F401,F403
from config.settings import DATABASES, INSTALLED_APPS, LOCAL_HOSTS, STORAGES

if DATABASES["default"]["HOST"] not in LOCAL_HOSTS:
    raise ImproperlyConfigured(
        f"Tests only run against a local database, not {DATABASES['default']['HOST']}"
    )

INSTALLED_APPS = [*INSTALLED_APPS, "tests.testapp"]

ALLOWED_HOSTS = ["testserver"]
SECURE_SSL_REDIRECT = False
STORAGES = {**STORAGES, "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}}

# The default hasher takes about half a second per password and almost every test creates a member:
# it was 10 of the 11 minutes of the run. Production keeps the default, in config/settings.py.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

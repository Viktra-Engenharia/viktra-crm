import pytest
from django.contrib.auth.models import User

from apps.core.models import TeamMember

PASSWORD = "senha-de-teste-123"
PROFILES = {
    "equipe": {},
    "cobranca": {"is_cobranca": True},
    "admin": {"is_admin": True},
    "diretoria": {"is_diretoria": True},
}


@pytest.fixture
def make_member(db):
    def make(username, profile="equipe", name=None, must_change_password=False, active=True):
        user = User.objects.create_user(username, password=PASSWORD, is_active=active)
        return TeamMember.objects.create(
            user=user, name=name or username.title(), active=active,
            must_change_password=must_change_password, **PROFILES[profile],
        )
    return make


@pytest.fixture
def login_as(client):
    def login(member):
        client.force_login(member.user)
        return client
    return login

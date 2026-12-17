"""Invented people for the journeys. The repository is public: nothing here is real."""

DIRECTOR = {"username": "dora.exemplo", "name": "Dora Exemplo"}
NEWCOMER = {"username": "teo.teste", "name": "Téo Teste"}
# What the newcomer chooses in place of the temporary password. Valid only in the test database.
CHOSEN_PASSWORD = "cavalo-azul-de-teste-42"


def director(make_member):
    """`make_member` is the fixture of tests/conftest.py."""
    return make_member(DIRECTOR["username"], "diretoria", name=DIRECTOR["name"])

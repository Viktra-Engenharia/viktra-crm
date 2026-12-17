"""Who and when on every change, archive instead of delete, no silent overwrite."""
import pytest

from apps.core.audit import StaleObject, get_actor, save_checked, use_actor
from tests.testapp.models import Widget


@pytest.mark.django_db
def test_actor_stamped_and_in_history(make_member):
    ana, bia = make_member("ana"), make_member("bia")
    with use_actor(ana):
        assert get_actor() == ana
        widget = Widget.objects.create(name="Primeiro")
    with use_actor(bia):
        widget.name = "Segundo"
        widget.save()
    assert get_actor() is None
    widget.refresh_from_db()
    assert (widget.created_by, widget.updated_by, widget.version) == (ana, bia, 2)
    assert [(h.name, h.history_user) for h in widget.history.order_by("history_date")] == [
        ("Primeiro", ana), ("Segundo", bia)]


@pytest.mark.django_db
def test_archive_hides_and_restore_brings_back(make_member):
    ana = make_member("ana")
    widget = Widget.objects.create(name="Arquivável")
    with use_actor(ana):
        widget.archive("Cadastro duplicado")
    assert not Widget.objects.filter(pk=widget.pk).exists()
    archived = Widget.all_objects.get(pk=widget.pk)
    assert (archived.archived_by, archived.archive_reason) == (ana, "Cadastro duplicado")
    assert archived.archived_at is not None
    archived.restore()
    restored = Widget.objects.get(pk=widget.pk)
    assert (restored.archived_at, restored.archived_by, restored.archive_reason) == (None, None, "")


@pytest.mark.django_db
def test_archive_requires_a_reason():
    widget = Widget.objects.create(name="Sem motivo")
    with pytest.raises(ValueError):
        widget.archive("  ")


@pytest.mark.django_db
def test_stale_version_refused_and_nothing_written():
    widget = Widget.objects.create(name="Original")
    mine, theirs = Widget.objects.get(pk=widget.pk), Widget.objects.get(pk=widget.pk)
    theirs.name = "Deles"
    save_checked(theirs, expected_version=1)
    mine.name = "Meu"
    with pytest.raises(StaleObject):
        save_checked(mine, expected_version=1)
    widget.refresh_from_db()
    assert (widget.name, widget.version) == ("Deles", 2)
    assert widget.history.count() == 2

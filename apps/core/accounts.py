"""Who may do what to team accounts (system design §4.8 and §5). The views only call these.

Every change runs in one transaction that first locks the whole team, so the rules are checked
against what is really stored, even with two requests at once (there is always one active director).
"""
import re
import secrets

from axes.models import AccessAttempt
from axes.utils import reset as clear_lockout
from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.core.exceptions import PermissionDenied
from django.db import IntegrityError, transaction
from django.http import Http404
from django.utils import timezone

from apps.core.audit import StaleObject, use_actor
from apps.core.models import TeamMember
from apps.core.permissions import can_manage_team

# No look-alikes (0 O, 1 l I): the password is copied by hand.
ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
PASSWORD_LENGTH = 12
USERNAME = re.compile(r"[a-z0-9.]{3,30}")


class AccountError(Exception):
    """A rule refused the change; the message is shown to the person."""


def temporary_password():
    return "".join(secrets.choice(ALPHABET) for _ in range(PASSWORD_LENGTH))


def can_edit(actor, target):
    """A director's account is only for the directors."""
    return can_manage_team(actor) and (actor.is_diretoria or not target.is_diretoria)


def can_reset(actor, target):
    return can_edit(actor, target) and target.active and (actor.is_diretoria or not target.is_cobranca)


def can_toggle(actor, target):
    return can_edit(actor, target) and actor.pk != target.pk


def locked_usernames():
    """Who is locked out right now by too many wrong passwords."""
    return set(AccessAttempt.objects.filter(
        failures_since_start__gte=settings.AXES_FAILURE_LIMIT,
        attempt_time__gte=timezone.now() - settings.AXES_COOLOFF_TIME,
    ).values_list("username", flat=True))


def _lock_team():
    return {member.pk: member for member in TeamMember.objects.select_for_update().order_by("pk")}


def _acting(team, actor):
    """The acting member as stored now: someone just removed or deactivated may do nothing."""
    me = team.get(actor.pk)
    if not can_manage_team(me):
        raise PermissionDenied
    return me


def _target(team, me, pk):
    target = team.get(pk)
    if target is None:
        raise Http404
    if not can_edit(me, target):
        raise AccountError("Só a Diretoria mexe na conta de um diretor.")
    return target


def _other_director(team, target):
    return any(m.is_diretoria and m.active and m.pk != target.pk for m in team.values())


def _clean_name(team, name, current=None):
    name = (name or "").strip()
    if not name:
        raise AccountError("Informe o nome.")
    if current is not None and name == current.name:
        return name
    if set('<>"&') & set(name):
        raise AccountError('O nome não pode ter os sinais < > " ou &.')
    if len(name) > 60:
        raise AccountError(f"O nome pode ter no máximo 60 caracteres (agora tem {len(name)}).")
    if name.casefold() == "empresa":
        raise AccountError("Esse nome é reservado para as metas da empresa. Escolha outro.")
    if any(m.name.casefold() == name.casefold() and m != current for m in team.values()):
        raise AccountError("Já existe alguém com esse nome.")
    return name


def _new_member(team, name, username, **flags):
    name = _clean_name(team, name)
    username = (username or "").strip().lower()
    if not USERNAME.fullmatch(username):
        raise AccountError("Usuário: 3 a 30 letras minúsculas, sem acento, números ou ponto.")
    if User.objects.filter(username__iexact=username).exists():
        raise AccountError("Esse usuário já existe.")
    password = temporary_password()
    try:
        with transaction.atomic():
            user = User.objects.create_user(username, password=password)
            member = TeamMember.objects.create(user=user, name=name, must_change_password=True, **flags)
    except IntegrityError:  # someone else took the name or the username a moment ago
        raise AccountError("Já existe alguém com esse nome ou usuário.") from None
    return member, password


def create_account(actor, name, username, is_admin=False, is_diretoria=False, is_cobranca=False):
    """Returns (member, temporary password). The password exists in clear only in this answer."""
    with transaction.atomic():
        team = _lock_team()
        me = _acting(team, actor)
        if (is_diretoria or is_cobranca) and not me.is_diretoria:
            raise AccountError("Só a Diretoria concede os perfis Diretoria e Cobrança.")
        with use_actor(me):
            return _new_member(team, name, username, is_admin=bool(is_admin),
                               is_diretoria=bool(is_diretoria), is_cobranca=bool(is_cobranca))


def create_first_director(name, username):
    """For the owner's own computer, when nobody can sign in to create accounts yet."""
    with transaction.atomic():
        team = _lock_team()
        if any(m.is_diretoria and m.active for m in team.values()):
            raise AccountError("Já existe um diretor ativo. Crie as outras contas em Equipe e acessos.")
        return _new_member(team, name, username, is_diretoria=True)


def update_account(actor, pk, name, is_admin=None, is_diretoria=None, is_cobranca=None, version=None):
    """A profile left as None stays as it is."""
    with transaction.atomic():
        team = _lock_team()
        me = _acting(team, actor)
        target = _target(team, me, pk)
        if version is not None and version != target.version:
            raise AccountError(StaleObject.message)
        flags = {key: getattr(target, key) if value is None else bool(value) for key, value in
                 {"is_admin": is_admin, "is_diretoria": is_diretoria, "is_cobranca": is_cobranca}.items()}
        changed = {key for key, value in flags.items() if value != getattr(target, key)}
        if changed & {"is_diretoria", "is_cobranca"} and not me.is_diretoria:
            raise AccountError("Só a Diretoria concede ou retira os perfis Diretoria e Cobrança.")
        if "is_diretoria" in changed and target.is_diretoria and target.active \
                and not _other_director(team, target):
            raise AccountError("Precisa haver ao menos um diretor ativo.")
        if target.pk == me.pk and changed & {"is_admin", "is_diretoria"}:
            raise AccountError("Você não pode mudar o seu próprio perfil Admin ou Diretoria.")
        target.name = _clean_name(team, name, current=target)
        for key, value in flags.items():
            setattr(target, key, value)
        with use_actor(me):
            target.save()
    return target


def reset_password(actor, pk):
    """New temporary password; also lifts a lockout and signs the person out everywhere."""
    with transaction.atomic():
        team = _lock_team()
        me = _acting(team, actor)
        target = _target(team, me, pk)
        if not target.active:
            raise AccountError("Conta desativada. Reative antes de redefinir a senha.")
        if not can_reset(me, target):
            raise AccountError("Só a Diretoria redefine a senha de quem tem o perfil Cobrança.")
        password = temporary_password()
        target.user.set_password(password)
        target.user.save(update_fields=["password"])
        target.must_change_password = True
        target._change_reason = "Senha redefinida (provisória)"
        with use_actor(me):
            target.save()
        clear_lockout(username=target.user.username)
    return target, password


def _delete_sessions(user):
    """So that reactivating does not bring back a session from before."""
    keys = [session.pk for session in Session.objects.iterator()
            if session.get_decoded().get("_auth_user_id") == str(user.pk)]
    Session.objects.filter(pk__in=keys).delete()


def set_active(actor, pk, active):
    """Deactivate or reactivate. Nothing is deleted."""
    with transaction.atomic():
        team = _lock_team()
        me = _acting(team, actor)
        target = _target(team, me, pk)
        if not active:
            if target.is_diretoria and target.active and not _other_director(team, target):
                raise AccountError("Precisa haver ao menos um diretor ativo.")
            if target.pk == me.pk:
                raise AccountError("Você não pode desativar a própria conta.")
        target.active = bool(active)
        target.user.is_active = bool(active)
        target.user.save(update_fields=["is_active"])
        if not active:
            _delete_sessions(target.user)
        with use_actor(me):
            target.save()
    return target

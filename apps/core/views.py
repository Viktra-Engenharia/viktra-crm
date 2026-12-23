from urllib.parse import urlsplit

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import logout, update_session_auth_hash
from django.contrib.auth.views import LoginView
from django.db import DatabaseError, connection, transaction
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_variables
from django.views.decorators.http import require_POST

from apps.core import accounts, services
from apps.core.audit import StaleObject
from apps.core.backup_status import last_backup_info
from apps.core.forms import ChangePasswordForm, FirstPasswordForm, LoginForm
from apps.core.live import live_response, live_version
from apps.core.screens import STALE, as_id, dialog, posted_version, refusal, saved
from apps.core.models import TeamMember


def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        database = True
    except DatabaseError:
        database = False
    age = None
    if database:
        try:
            age = last_backup_info()["age_hours"]
        except DatabaseError:
            database = False
    return JsonResponse(
        {"status": "ok" if database else "error", "db": database, "last_backup_age_hours": age},
        status=200 if database else 503,
    )


class SignInView(LoginView):
    template_name = "login.html"
    authentication_form = LoginForm

    def get(self, request, *args, **kwargs):
        if request.member:
            return redirect("home")
        return super().get(request, *args, **kwargs)

    def form_valid(self, form):
        response = super().form_valid(form)
        keep = form.cleaned_data["keep"]
        self.request.session.set_expiry(settings.KEEP_SIGNED_IN_AGE if keep else settings.SESSION_COOKIE_AGE)
        return response


def locked_out(request, response=None, credentials=None):
    """django-axes calls this instead of the login page when the username is locked."""
    return render(request, "login.html", {"form": LoginForm(request), "locked": True}, status=429)


WRONG_PASSWORD_LIMIT = 5


def password(request):
    member = request.member
    forced = member.must_change_password
    form_class = FirstPasswordForm if forced else ChangePasswordForm
    form = form_class(request.user, request.POST or None)
    if form.is_valid():
        with transaction.atomic():
            form.save()
            if forced:
                member.must_change_password = False
                member.save(update_fields=["must_change_password"])
        # Stays signed in here, with the same session length; other devices are signed out.
        update_session_auth_hash(request, form.user)
        request.session.pop("wrong_passwords", None)
        return redirect("home")
    if not forced and form.is_bound and form.has_error("old_password", "password_incorrect"):
        # An open session must not be a place to guess the password without limit.
        wrong = request.session.get("wrong_passwords", 0) + 1
        if wrong >= WRONG_PASSWORD_LIMIT:
            logout(request)
            return redirect("login")
        request.session["wrong_passwords"] = wrong
    return render(request, "password.html", {"form": form, "forced": forced})


def team_list(request):
    me = request.member
    locked = accounts.locked_usernames()
    rows = [{"person": person, "you": person.pk == me.pk, "locked": person.user.username in locked,
             "edit": accounts.can_edit(me, person), "reset": accounts.can_reset(me, person),
             "toggle": accounts.can_toggle(me, person)}
            for person in TeamMember.objects.select_related("user")]
    return {"rows": rows}


def team_page(request, **shown):
    """The list. `shown` carries a temporary password, rendered here and kept nowhere else."""
    version = live_version()  # before the rows are read
    return render(request, "core/team.html", {"live_version": version, **team_list(request), **shown})


def team(request):
    return team_page(request)


def team_rows(request):
    """The list alone, for its refresh: no password, notice or form is ever part of it."""
    return live_response(request, "core/_team_rows.html", lambda: team_list(request))


def posted_flag(request, name, shown):
    """A box that was not on the form (or was disabled) changes nothing; a forged one is still checked."""
    if name in request.POST:
        return True
    return False if shown else None


@never_cache
@sensitive_variables("password")
def team_new(request):
    error = None
    if request.method == "POST":
        try:
            person, password = accounts.create_account(
                request.member, request.POST.get("name"), request.POST.get("username"),
                **{name: name in request.POST for name in ("is_admin", "is_diretoria", "is_cobranca")})
        except accounts.AccountError as refused:
            error = str(refused)
        else:
            return team_page(request, title="Conta criada", person=person, password=password)
    return render(request, "core/team_form.html", {"error": error, "data": request.POST})


def team_edit(request, pk):
    me = request.member
    person = get_object_or_404(TeamMember.objects.select_related("user"), pk=pk)
    if not accounts.can_edit(me, person):
        messages.error(request, "Só a Diretoria mexe na conta de um diretor.")
        return redirect("team")
    own = person.pk == me.pk
    error = None
    if request.method == "POST":
        try:
            accounts.update_account(
                me, pk, request.POST.get("name"),
                is_admin=posted_flag(request, "is_admin", not own),
                is_diretoria=posted_flag(request, "is_diretoria", me.is_diretoria and not own),
                is_cobranca=posted_flag(request, "is_cobranca", me.is_diretoria),
                version=posted_version(request))
        except accounts.AccountError as refused:
            error = str(refused)
        else:
            messages.success(request, "Alterações salvas.")
            return redirect("team")
        person.refresh_from_db()
    return render(request, "core/team_form.html", {"error": error, "person": person, "own": own, "data": {
        "name": person.name, "is_admin": person.is_admin, "is_diretoria": person.is_diretoria,
        "is_cobranca": person.is_cobranca}})


@require_POST
@never_cache
@sensitive_variables("password")
def team_reset(request, pk):
    try:
        person, password = accounts.reset_password(request.member, pk)
    except accounts.AccountError as refused:
        messages.error(request, str(refused))
        return redirect("team")
    if person.pk == request.member.pk:
        # Stays signed in to read the password; the next page asks for a new one.
        update_session_auth_hash(request, person.user)
    return team_page(request, title="Senha redefinida", person=person, password=password)


@require_POST
def team_access(request, pk):
    active = request.POST.get("active") == "1"
    try:
        person = accounts.set_active(request.member, pk, active)
    except accounts.AccountError as refused:
        messages.error(request, str(refused))
    else:
        messages.success(request, f"{person.name} pode entrar de novo." if active
                         else f"{person.name} foi desativada e saiu de todos os aparelhos.")
    return redirect("team")


def task_alerts(request):
    """The task badge of the menu; the count comes from the nav context processor."""
    return render(request, "core/_task_alerts.html")


# Pages of one record, by the first part of their address: (what is deleted, the list to go back to).
RECORD_PAGES = {"leads": ("lead", "leads"), "prospects": ("client", "prospects"),
                "empreendimentos": ("site", "empreendimentos"), "orcamentos": ("quote", "orcamentos")}


def _page_gone(request, deleted):
    """The list to go to when the page the person is on was of something just deleted; else None."""
    parts = urlsplit(request.headers.get("HX-Current-URL", "")).path.split("/")
    if len(parts) > 2 and parts[1] in RECORD_PAGES:
        kind, list_route = RECORD_PAGES[parts[1]]
        if as_id(parts[2]) in deleted.ids(kind):
            return reverse(list_route)
    return None


def delete_record(request, kind, pk):
    """Excluir definitivamente: what goes, then the confirmation. The rules are in services.py."""
    if kind not in services.MODELS:
        raise Http404
    title, error = "Excluir definitivamente", None
    try:
        if request.method == "POST":
            try:
                deleted = services.delete_record(request.member, kind, pk, posted_version(request),
                                                 request.POST.get("seen", ""))
            except StaleObject:
                error = STALE
            except services.DeletionError as refused:
                error = str(refused)
            else:
                return saved(f"{deleted.name} excluído definitivamente.", goto=_page_gone(request, deleted))
        preview = services.preview(request.member, kind, pk)
    except services.DeletionError as refused:
        return refusal(request, title, str(refused))
    if preview.blockers:
        error = "Não dá para excluir."
    return dialog(request, "core/delete_dialog.html", {"title": title, "preview": preview}, error=error)

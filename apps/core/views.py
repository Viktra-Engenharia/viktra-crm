from django.conf import settings
from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.views import LoginView
from django.db import DatabaseError, connection, transaction
from django.http import JsonResponse
from django.shortcuts import redirect, render

from apps.core.forms import ChangePasswordForm, FirstPasswordForm, LoginForm


def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        database = True
    except DatabaseError:
        database = False
    return JsonResponse(
        {"status": "ok" if database else "error", "db": database, "last_backup_age_hours": None},
        status=200 if database else 503,
    )


def home(request):
    return render(request, "home.html")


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
        return redirect("home")
    return render(request, "password.html", {"form": form, "forced": forced})

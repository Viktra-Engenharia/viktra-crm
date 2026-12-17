"""Sign-in and password forms."""
from django import forms
from django.contrib.auth.forms import AuthenticationForm, PasswordChangeForm, SetPasswordForm
from django.core.exceptions import ValidationError

from apps.core.models import TeamMember

WRONG_LOGIN = "Usuário ou senha incorretos."


class LoginForm(AuthenticationForm):
    keep = forms.BooleanField(required=False, label="Manter conectado neste aparelho")

    error_messages = {"invalid_login": WRONG_LOGIN, "inactive": WRONG_LOGIN}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["username"].label = "Usuário"
        self.fields["username"].widget.attrs.update(autocapitalize="none", spellcheck="false")
        self.fields["password"].label = "Senha"

    def clean_username(self):
        return self.cleaned_data["username"].lower()

    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not TeamMember.objects.filter(user=user, active=True).exists():
            raise ValidationError(WRONG_LOGIN, code="invalid_login")


class NewPasswordMixin:
    """The new password must differ from the one in use, temporary or not."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["new_password1"].label = "Nova senha (mínimo 10 caracteres)"
        self.fields["new_password2"].label = "Repita a nova senha"
        for name in ("new_password1", "new_password2"):
            self.fields[name].help_text = ""

    def clean_new_password1(self):
        password = self.cleaned_data["new_password1"]
        if self.user.check_password(password):
            raise ValidationError("Escolha uma senha diferente da atual.")
        return password


class FirstPasswordForm(NewPasswordMixin, SetPasswordForm):
    """Replaces a temporary password: the person has just typed it to sign in."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["new_password1"].widget.attrs["autofocus"] = True


class ChangePasswordForm(NewPasswordMixin, PasswordChangeForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["old_password"].label = "Senha atual"

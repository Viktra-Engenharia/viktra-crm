"""Every page needs a signed-in team member with the right profile (system design §4.8 and §5)."""
from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.auth import logout
from django.contrib.auth.views import redirect_to_login
from django.core.exceptions import PermissionDenied
from django.http import HttpResponse, HttpResponseRedirect
from django.urls import Resolver404, resolve, reverse

from apps.core import access
from apps.core.audit import use_actor
from apps.core.models import TeamMember


class LoginRequiredMiddleware:
    """Sets request.member, stamps saves with it, and turns away whoever may not see the page."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.member = None
        # /health answers before the session is read, so it works with the database down.
        if request.path == reverse("health") or request.path.startswith(settings.STATIC_URL):
            return self.get_response(request)

        if request.user.is_authenticated:
            member = TeamMember.objects.filter(user=request.user).first()
            if member is None or not member.active:
                logout(request)
            else:
                request.member = member

        target = self.redirect_target(request)
        if target:
            return self.redirect(request, target)
        with use_actor(request.member):
            return self.get_response(request)

    def process_view(self, request, view_func, view_args, view_kwargs):
        """Runs once the address is resolved, so an unknown one is still a 404."""
        if not access.allows(request.member, access.level_of(request.resolver_match)):
            raise PermissionDenied

    def is_public(self, request):
        try:
            match = resolve(request.path_info)
        except Resolver404:
            return False
        return access.level_of(match) == "public"

    def redirect_target(self, request):
        if request.member is None:
            if self.is_public(request):
                return None
            return self.login_url(request)
        if request.member.must_change_password:
            if request.path not in (reverse("password"), reverse("logout")):
                return reverse("password")
        return None

    def login_url(self, request):
        """The login page, remembering where the person was. The login view only follows local addresses."""
        if request.path == reverse("logout"):
            return reverse("login")
        next_url = request.get_full_path()
        if "HX-Request" in request.headers:
            # The request is for a piece of a page; go back to the page itself.
            page = urlsplit(request.headers.get("HX-Current-URL", ""))
            next_url = f"{page.path}?{page.query}" if page.query else page.path
        if not next_url:
            return reverse("login")
        return redirect_to_login(next_url).url

    def redirect(self, request, target):
        if "HX-Request" in request.headers:
            # htmx would swap a followed redirect into the page; this header moves the whole window.
            response = HttpResponse(status=204)
            response["HX-Redirect"] = target
            return response
        return HttpResponseRedirect(target)

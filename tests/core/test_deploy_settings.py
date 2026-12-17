import yaml

from tests.core.settings_probe import ROOT, read_setting, run

HOST = "viktra-crm.onrender.com"


def test_check_deploy_clean():
    result = run(["manage.py", "check", "--deploy", "--fail-level", "WARNING"],
                 RENDER_EXTERNAL_HOSTNAME=HOST)
    assert result.returncode == 0, result.stderr


def test_render_hostname_is_allowed():
    assert read_setting("s.ALLOWED_HOSTS", RENDER_EXTERNAL_HOSTNAME=HOST) == [HOST]
    assert read_setting("s.CSRF_TRUSTED_ORIGINS", RENDER_EXTERNAL_HOSTNAME=HOST) == [f"https://{HOST}"]


def test_render_yaml_stays_free_and_holds_no_secret():
    blueprint = yaml.safe_load((ROOT / "render.yaml").read_text(encoding="utf-8"))
    assert "databases" not in blueprint
    [web] = blueprint["services"]
    assert (web["plan"], web["region"]) == ("free", "virginia")
    assert web["healthCheckPath"] == "/health"
    assert web["autoDeployTrigger"] == "checksPass"
    # Only names go in the repository: every value is typed in Render or generated there.
    for variable in web["envVars"]:
        assert "value" not in variable, variable["key"]
        assert variable.get("sync") is False or variable.get("generateValue") is True
    assert (ROOT / ".python-version").read_text().strip() == "3.14"

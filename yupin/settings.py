import os
import secrets
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl, unquote

BASE_DIR = Path(__file__).resolve().parent.parent
PRODUCTION = bool(os.environ.get("VERCEL") or os.environ.get("DATABASE_URL"))
DEBUG = not PRODUCTION
if PRODUCTION:
    SECRET_KEY = os.environ["SECRET_KEY"]
    database = urlsplit(os.environ["DATABASE_URL"])
    if database.scheme not in ("postgres", "postgresql") or not database.hostname:
        raise RuntimeError("В production требуется PostgreSQL")
    DATABASES = {"default": {
        "ENGINE": "django.db.backends.postgresql", "NAME": unquote(database.path.lstrip("/")),
        "USER": unquote(database.username or ""), "PASSWORD": unquote(database.password or ""),
        "HOST": database.hostname, "PORT": database.port or 5432,
        "OPTIONS": dict(parse_qsl(database.query)), "CONN_MAX_AGE": 0,
    }}
else:
    local = BASE_DIR / ".local"
    local.mkdir(mode=0o700, exist_ok=True)
    keyfile = local / "django-key"
    if not keyfile.exists():
        try:
            with os.fdopen(os.open(keyfile, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as handle:
                handle.write(secrets.token_urlsafe(64))
        except FileExistsError:
            pass
    keyfile.chmod(0o600)
    SECRET_KEY = keyfile.read_text()
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": local / "shop.sqlite3",
                             "OPTIONS": {"transaction_mode": "IMMEDIATE", "timeout": 10}}}

hosts = [os.getenv(key, "") for key in ("VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_BRANCH_URL")]
hosts += os.getenv("ALLOWED_HOSTS", "").split(",")
ALLOWED_HOSTS = [h.strip() for h in hosts if h.strip()] + ["localhost", "127.0.0.1", "[::1]"]
ROOT_URLCONF = "yupin.urls"
WSGI_APPLICATION = "yupin.wsgi.application"
INSTALLED_APPS = ["django.contrib.auth", "django.contrib.contenttypes", "django.contrib.sessions",
                  "django.contrib.staticfiles", "shop"]
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware", "django.contrib.sessions.middleware.SessionMiddleware",
              "django.middleware.common.CommonMiddleware", "django.middleware.csrf.CsrfViewMiddleware",
              "django.contrib.auth.middleware.AuthenticationMiddleware", "django.middleware.clickjacking.XFrameOptionsMiddleware"]
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "DIRS": [BASE_DIR / "templates"],
              "APP_DIRS": True, "OPTIONS": {"context_processors": ["django.template.context_processors.request"]}}]
CSRF_FAILURE_VIEW = "shop.http.csrf_error"
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = PRODUCTION
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https") if PRODUCTION else None
SECURE_REFERRER_POLICY = "no-referrer"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "static"]
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
LANGUAGE_CODE = "ru"
TIME_ZONE = "Asia/Yakutsk"
USE_TZ = True
DATA_UPLOAD_MAX_MEMORY_SIZE = 4 * 1024 * 1024

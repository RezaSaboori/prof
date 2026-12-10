import sys, os
from pathlib import Path
from dotenv import load_dotenv
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent
load_dotenv(BASE_DIR / '.env')
sys.path.insert(0, str(BASE_DIR / 'apps'))

SECRET_KEY = os.getenv('DJANGO_SECRET_KEY', 'django-insecure-change-me')
DEBUG = os.getenv('DEBUG', 'True') == 'True'
SITE_PIN = os.getenv('SITE_PIN', 'specialpin')

ALLOWED_HOSTS = ['proflab.us','www.proflab.us',  'prof-8jy6.onrender.com', 'onrender.com', 'dietpi.taild764a0.ts.net', '100.97.116.21', 'localhost', '127.0.0.1']

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    # App commands take precedence over staticfiles' runserver. Our command
    # subclasses it, preserving static serving while owning the local worker.
    'apps.dashboard',
    'django.contrib.staticfiles',
    'social_django',        # ← new
    'apps.core',
    'apps.landing_page',
    'apps.authentication',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'apps.core.middleware.SitePinMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'apps.core.middleware.FrontendApiMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'social_django.middleware.SocialAuthExceptionMiddleware',  # ← new
]
ROOT_URLCONF = 'prof.urls'

TEMPLATES = [{
    'BACKEND': 'django.template.backends.django.DjangoTemplates',
    'DIRS': [REPO_ROOT / 'frontend' / 'templates'],
    'APP_DIRS': True,
    'OPTIONS': {'context_processors': [
        'django.template.context_processors.request',
        'django.contrib.auth.context_processors.auth',
        'django.contrib.messages.context_processors.messages',
        'social_django.context_processors.backends',       # ← new
        'social_django.context_processors.login_redirect', # ← new
    ]},
}]

WSGI_APPLICATION = 'prof.wsgi.application'

DATABASES = {'default': {
    'ENGINE': 'django.db.backends.sqlite3',
    'NAME': BASE_DIR / 'db.sqlite3',
}}

# ── Auth backends ──────────────────────────────────────────────────
AUTHENTICATION_BACKENDS = [
    'social_core.backends.google.GoogleOAuth2',
    'django.contrib.auth.backends.ModelBackend',
]

# ──  developers.brandfetch.com client id (logo retrieval)───────────────────────────────────────────────
BRANDFETCH_CLIENT_ID = "1idEEGGN6lu7WKnQYIe"

# ── Google OAuth 2.0 ───────────────────────────────────────────────
SOCIAL_AUTH_GOOGLE_OAUTH2_AUTH_EXTRA_ARGUMENTS = {'prompt': 'select_account'}
SOCIAL_AUTH_STRATEGY = 'apps.authentication.strategy.ProfSocialStrategy'
SOCIAL_AUTH_GOOGLE_OAUTH2_FIELDS_STORED_IN_SESSION = ['remember']
SOCIAL_AUTH_GOOGLE_OAUTH2_KEY    = os.getenv('GOOGLE_CLIENT_ID', '')
SOCIAL_AUTH_GOOGLE_OAUTH2_SECRET = os.getenv('GOOGLE_CLIENT_SECRET', '')
SOCIAL_AUTH_GOOGLE_OAUTH2_SCOPE = [
    'openid',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile',
]

SOCIAL_AUTH_PIPELINE = (
    'social_core.pipeline.social_auth.social_details',
    'social_core.pipeline.social_auth.social_uid',
    'social_core.pipeline.social_auth.auth_allowed',
    'social_core.pipeline.social_auth.social_user',
    'social_core.pipeline.user.get_username',
    'social_core.pipeline.user.create_user',
    'social_core.pipeline.social_auth.associate_user',
    'social_core.pipeline.social_auth.load_extra_data',
    'social_core.pipeline.user.user_details',
    'apps.authentication.pipeline.sync_supabase_user',  # ← our custom step
)

SOCIAL_AUTH_LOGIN_REDIRECT_URL    = '/dashboard/'
SOCIAL_AUTH_NEW_USER_REDIRECT_URL = '/dashboard/'

# ── Supabase credentials ───────────────────────────────────────────
SUPABASE_URL              = os.getenv('SUPABASE_URL', '')
SUPABASE_ANON_KEY         = os.getenv('SUPABASE_ANON_KEY', '')
SUPABASE_SERVICE_ROLE_KEY = os.getenv('SUPABASE_SERVICE_ROLE_KEY', '')

# ── Stripe ─────────────────────────────────────────────────────────
STRIPE_SECRET_KEY    = os.getenv('STRIPE_SECRET_KEY', '')
STRIPE_WEBHOOK_SECRET = os.getenv('STRIPE_WEBHOOK_SECRET', '')

# ── n8n Gateway Webhook ────────────────────────────────────────────
N8N_GATEWAY_URL_MENTOR = os.getenv('N8N_GATEWAY_URL_MENTOR', 'https://n8n.proflab.us/webhook/mentor')
N8N_API_URL = os.getenv('N8N_API_URL', 'https://n8n.proflab.us/api/v1')
N8N_API_KEY = os.getenv('N8N_API_KEY', '')
N8N_CF_ACCESS_CLIENT_ID = os.getenv('N8N_CF_ACCESS_CLIENT_ID', '')
N8N_CF_ACCESS_CLIENT_SECRET = os.getenv('N8N_CF_ACCESS_CLIENT_SECRET', '')
N8N_MENTOR_WORKFLOW_ID = os.getenv('N8N_MENTOR_WORKFLOW_ID', 'JA18zduPz7acBQCaYwenZ')
N8N_SEARCH_WORKFLOW_ID = os.getenv('N8N_SEARCH_WORKFLOW_ID', 'W5wVCLSPTQivJpxK')
RESUME_EXECUTION_TRACKING = os.getenv('RESUME_EXECUTION_TRACKING', 'false').lower() == 'true'
N8N_RESUME_WORKFLOW_ID = os.getenv('N8N_RESUME_WORKFLOW_ID', '')
N8N_GATEWAY_URL_SEARCH = os.getenv('N8N_GATEWAY_URL_SEARCH', 'https://n8n.proflab.us/webhook/search')
N8N_GATEWAY_SECRET_HEADER_NAME_SEARCH = os.getenv('N8N_GATEWAY_SECRET_HEADER_NAME_SEARCH', 'Search-Workflow-Secret')
N8N_GATEWAY_SECRET_HEADER_VALUE_SEARCH = os.getenv('N8N_GATEWAY_SECRET_HEADER_VALUE_SEARCH', '')
N8N_GATEWAY_URL_CUSTOM = os.getenv('N8N_GATEWAY_URL_CUSTOM', 'https://n8n.proflab.us/webhook/custom')
N8N_GATEWAY_SECRET_HEADER_NAME_CUSTOM = os.getenv('N8N_GATEWAY_SECRET_HEADER_NAME_CUSTOM', 'Custom-Workflow-Secret')
N8N_GATEWAY_SECRET_HEADER_VALUE_CUSTOM = os.getenv('N8N_GATEWAY_SECRET_HEADER_VALUE_CUSTOM', '')
N8N_GATEWAY_SECRET_HEADER_NAME_MENTOR = os.getenv('N8N_GATEWAY_SECRET_HEADER_NAME_MENTOR', 'Mentor-Workflow-Secret')
N8N_GATEWAY_SECRET_HEADER_VALUE_MENTOR = os.getenv('N8N_GATEWAY_SECRET_HEADER_VALUE_MENTOR', '')
N8N_GATEWAY_URL_RESUME_CHAT = os.getenv('N8N_GATEWAY_URL_RESUME_CHAT', '')
N8N_GATEWAY_SECRET_HEADER_NAME_RESUME_CHAT = os.getenv('N8N_GATEWAY_SECRET_HEADER_NAME_RESUME_CHAT', 'Resume-Chat-Workflow-Secret')
N8N_GATEWAY_SECRET_HEADER_VALUE_RESUME_CHAT = os.getenv('N8N_GATEWAY_SECRET_HEADER_VALUE_RESUME_CHAT', '')
N8N_GATEWAY_URL_LETTER_CHAT = os.getenv('N8N_GATEWAY_URL_LETTER_CHAT', '')
N8N_GATEWAY_SECRET_HEADER_NAME_LETTER_CHAT = os.getenv('N8N_GATEWAY_SECRET_HEADER_NAME_LETTER_CHAT', 'Letter-Chat-Workflow-Secret')
N8N_GATEWAY_SECRET_HEADER_VALUE_LETTER_CHAT = os.getenv('N8N_GATEWAY_SECRET_HEADER_VALUE_LETTER_CHAT', '')

N8N_GATEWAY_URL                  = os.getenv('N8N_GATEWAY_URL', '')
N8N_GATEWAY_SECRET_HEADER_NAME   = os.getenv('N8N_GATEWAY_SECRET_HEADER_NAME', 'X-Workflow-Secret')
N8N_GATEWAY_SECRET_HEADER_VALUE  = os.getenv('N8N_GATEWAY_SECRET_HEADER_VALUE', '')

# ── Social Auth: Increase timeout for slow connections ──────────────
REQUESTS_TIMEOUT = 15.0
SOCIAL_AUTH_REQUESTS_TIMEOUT = 15.0

# ── Session: "stay signed in" = 30-day cookie ─────────────────────
SESSION_COOKIE_AGE           = 60 * 60 * 24 * 30  # 30 days
SESSION_SAVE_EVERY_REQUEST   = False
SESSION_EXPIRE_AT_BROWSER_CLOSE = False

# ── Standard boilerplate (keep the rest of your existing settings) ─
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Tehran'
USE_I18N = True
USE_TZ = True
STATIC_URL = 'static/'
STATICFILES_DIRS = []
STATIC_ROOT = BASE_DIR / 'staticfiles'
MEDIA_URL = 'media/'
MEDIA_ROOT = BASE_DIR / 'media'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
# Dispatch readiness is verified by Django from credentials, worker health,
# the published workflow's correlation metadata and the atomic wallet RPC.
WORKFLOW_WORKER_AUTOSTART = os.getenv('WORKFLOW_WORKER_AUTOSTART', 'false').lower() == 'true'
WORKFLOW_WORKER_INTERVAL = int(os.getenv('WORKFLOW_WORKER_INTERVAL', '30'))
WORKFLOW_WORKER_MAX_AGE = int(os.getenv('WORKFLOW_WORKER_MAX_AGE', '90'))
if not 0 < WORKFLOW_WORKER_INTERVAL < WORKFLOW_WORKER_MAX_AGE:
    raise ImproperlyConfigured('Worker interval must be positive and shorter than its heartbeat maximum age.')
LOGIN_URL = 'authentication:login'
LOGIN_REDIRECT_URL = 'dashboard:index'
LOGOUT_REDIRECT_URL = 'landing_page:home'

# React is the only application presentation layer.
VITE_DEV_SERVER_URL = os.getenv('VITE_DEV_SERVER_URL', '')
FRONTEND_DIST_DIR = REPO_ROOT / 'frontend' / 'dist'
if FRONTEND_DIST_DIR.exists():
    STATICFILES_DIRS.append(('frontend', FRONTEND_DIST_DIR))

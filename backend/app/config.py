import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR") or ROOT / "data")
DATA_DIR.mkdir(parents=True, exist_ok=True)


class Config(BaseSettings):
    """Secrets and provider credentials, read from backend/.env (never committed)."""
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    # Upstox: create an app at https://account.upstox.com/developer/apps
    upstox_api_key: str = ""
    upstox_api_secret: str = ""
    # Optional one-year read-only token (Upstox developer apps > Analytics > Generate Token): no daily login needed
    upstox_analytics_token: str = ""
    upstox_redirect_uri: str = ""  # optional override; default is api_url + /api/brokers/upstox/callback

    # Fyers: create an app at https://myapi.fyers.in/dashboard
    fyers_app_id: str = ""
    fyers_secret: str = ""

    # Angel One SmartAPI: create an app at https://smartapi.angelone.in/ (publisher login needs only the API key)
    angel_api_key: str = ""

    # Postgres address (Neon or a local server). Empty = the local SQLite file backend/stocks.db
    database_url: str = ""
    # Postgres schema for the tables ("" = public). Local PostgreSQL here keeps one schema per app, so use lsstocks there
    db_schema: str = ""

    # Public address of this API, used to build each broker's redirect (callback) URL
    api_url: str = "http://localhost:8201"

    # Email (SMTP). For Gmail use smtp.gmail.com:465 with an app password.
    smtp_host: str = ""
    smtp_port: int = 465
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""

    # WhatsApp Cloud API (Meta). Business-initiated messages need an approved template.
    whatsapp_token: str = ""
    whatsapp_phone_id: str = ""
    whatsapp_template: str = ""
    whatsapp_template_lang: str = "en"

    # Sign-in. On by default; AUTH_REQUIRED=false is for local work only. If AUTH_SECRET is empty a random one is created in backend/data.
    auth_required: bool = True
    auth_secret: str = ""
    # Sign-up on the sign-in screen: always open for the very first account, and after that only if this code is set
    # (people must type it). Each account has its own portfolio; the watchlists and the broker session are shared.
    signup_code: str = ""
    # what a new sign-up gets: free (no expiry), 1m, 3m or 6m. The owner can change anyone's plan afterwards.
    signup_plan: str = "free"  # free = no expiry; trial (3 days), 1m, 3m, 6m lock the app when they run out
    # what a new account sees: education (indicator explanations only) or full (signals, trade ideas, alerts).
    # An admin switches each account on the Users page.
    signup_mode: str = "education"
    # anyone can create an account (SIGNUP_OPEN=false closes it to everyone but the owner's create-user.cmd)
    signup_open: bool = True
    # shown on the subscribe screen; leave empty to show no price. Example: PRICE_1M="Rs 199"
    price_1m: str = ""
    price_3m: str = ""
    price_6m: str = ""
    # Razorpay (https://dashboard.razorpay.com > Settings > API Keys; start with the Test keys). Empty = no online payment,
    # people send a payment reference instead. The webhook secret is the one you type when you add the webhook there.
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    subscribe_contact: str = ""  # e.g. "WhatsApp 98765 43210 or pay@yourdomain.com", shown to people whose plan ended
    # Optional first account, created at start-up only while there are no accounts (or use: python -m app.users create <name>)
    admin_username: str = ""
    admin_password: str = ""
    # Extra websites allowed to call this API, comma separated, e.g. https://stox.venustechnosoft.com
    cors_origins: str = ""

    # Where the browser lands after Upstox login
    web_url: str = "http://localhost:5191"


    def redirect_uri(self, broker: str) -> str:
        """The URL each broker sends the user back to after login; register exactly this in the broker's app."""
        if broker == "upstox" and self.upstox_redirect_uri:
            return self.upstox_redirect_uri
        return f"{self.api_url.rstrip('/')}/api/brokers/{broker}/callback"


config = Config()

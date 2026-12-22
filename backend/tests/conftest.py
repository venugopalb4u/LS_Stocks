import os
import tempfile

# Must run before app.db is imported: tests never touch the real stocks.db.
os.environ["STOCKS_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["DB_SCHEMA"] = ""
# tests must never send real email or WhatsApp, whatever backend/.env holds
for _k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"):
    os.environ[_k] = ""
os.environ["DATABASE_URL"] = ""  # even if backend/.env points at Postgres, tests use their own SQLite file

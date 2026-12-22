import os
import tempfile

# Must run before app.db is imported: tests never touch the real stocks.db.
os.environ["STOCKS_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["DB_SCHEMA"] = ""
os.environ["DATABASE_URL"] = ""  # even if backend/.env points at Postgres, tests use their own SQLite file

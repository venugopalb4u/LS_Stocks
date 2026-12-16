import os
import tempfile

# Must run before app.db is imported: tests never touch the real stocks.db.
os.environ["STOCKS_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")

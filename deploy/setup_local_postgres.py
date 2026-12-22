"""Point development at the local PostgreSQL (database LS_Stocks, schema lsstocks, like the other apps) and copy the SQLite dev data into it.

    cd backend
    .venv\\Scripts\\python.exe ..\\deploy\\setup_local_postgres.py <postgres-user> [database-name] [schema]

Asks for the Postgres password (not echoed to history), creates the database if it does not exist,
writes DATABASE_URL into backend/.env, and copies backend/stocks.db into it when the database is empty.
"""
import getpass
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

import psycopg

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / "backend"


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    user = sys.argv[1]
    name = sys.argv[2] if len(sys.argv) > 2 else "LS_Stocks"
    schema = sys.argv[3] if len(sys.argv) > 3 else "lsstocks"
    password = os.environ.get("PGPASSWORD") or getpass.getpass(f"Password of Postgres user '{user}': ")
    with psycopg.connect(host="localhost", port=5432, user=user, password=password, dbname="postgres", autocommit=True) as c:
        if not c.execute("select 1 from pg_database where datname = %s", (name,)).fetchone():
            c.execute(f'create database "{name}"')
            print(f"Created database {name}")
        else:
            print(f"Database {name} already exists")
    url = f"postgresql://{quote(user, safe='')}:{quote(password, safe='')}@localhost:5432/{name}"
    env = BACKEND / ".env"
    text = env.read_text(encoding="utf-8") if env.exists() else ""
    for key, val in (("DATABASE_URL", url), ("DB_SCHEMA", schema)):
        if re.search(rf"^{key}=", text, re.M):
            text = re.sub(rf"^{key}=.*$", lambda _, k=key, v=val: f"{k}={v}", text, flags=re.M)
        else:
            text = text.rstrip("\n") + f"\n{key}={val}\n"
    env.write_text(text, encoding="utf-8")
    print("Wrote DATABASE_URL to backend/.env (this file is not committed)")
    py = BACKEND / ".venv" / "Scripts" / "python.exe"
    return subprocess.call([str(py), str(HERE / "migrate_sqlite_to_postgres.py"), url], cwd=BACKEND, env={**os.environ, "DB_SCHEMA": schema})


if __name__ == "__main__":
    raise SystemExit(main())

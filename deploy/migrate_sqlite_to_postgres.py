"""Copy the app's current database (whatever backend/.env points at: local Postgres, or backend/stocks.db) into another Postgres, such as Neon.

    cd backend
    $env:TARGET_URL = Read-Host "Neon connection string"
    .\\.venv\\Scripts\\python.exe ..\\deploy\\migrate_sqlite_to_postgres.py $env:TARGET_URL [--schema NAME] [--force]

The tables are created in the target if missing (in the `public` schema unless --schema is given).
It refuses to copy into a database that already has accounts, so it never overwrites what is live. --force copies anyway.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "backend"))

from sqlalchemy import func, inspect, select, text  # noqa: E402

from app import db  # noqa: E402


def main() -> int:
    argv = sys.argv[1:]
    force = "--force" in argv
    schema = argv[argv.index("--schema") + 1] if "--schema" in argv else ""
    args = [a for i, a in enumerate(argv) if not a.startswith("--") and not (i and argv[i - 1] == "--schema")]
    if not args:
        print(__doc__)
        return 2
    target_url = args[0]
    for old in ("postgres://", "postgresql://"):
        if target_url.startswith(old):
            target_url = "postgresql+psycopg://" + target_url[len(old):]
    if not target_url.startswith("postgresql"):
        print("The target must be a Postgres address (postgresql://...).")
        return 2
    src = db.engine
    dst = db.make_engine(target_url, schema)
    if str(src.url).split("?")[0] == str(dst.url).split("?")[0] and db.database_schema() == schema:
        print("Source and target are the same database.")
        return 2
    print(f"From: {src.url.drivername} {src.url.database}  schema '{db.database_schema() or 'default'}'")
    print(f"To:   {dst.url.drivername} {dst.url.host}/{dst.url.database}  schema '{schema or 'public'}'")
    db.Base.metadata.create_all(dst)
    with dst.connect() as c:
        if not force and c.execute(select(func.count()).select_from(db.User.__table__)).scalar():
            print("The target database already has accounts. Nothing copied (use --force to copy anyway).")
            return 1
    have = set(inspect(src).get_table_names(schema=None if src.dialect.name == "sqlite" else (db.database_schema() or None)))
    total = 0
    with src.connect() as s, dst.begin() as d:
        for table in db.Base.metadata.sorted_tables:
            if table.name not in have:
                continue
            rows = [dict(r._mapping) for r in s.execute(select(table))]
            if not rows:
                continue
            for i in range(0, len(rows), 500):
                d.execute(table.insert(), rows[i:i + 500])
            total += len(rows)
            print(f"  {table.name}: {len(rows)} rows")
            # keep the id counter ahead of the copied ids
            for col in table.primary_key.columns:
                if col.autoincrement is not False and col.type.python_type is int:
                    full = f'"{schema}".{table.name}' if schema else table.name
                    d.execute(text(f"SELECT setval(pg_get_serial_sequence('{full}', '{col.name}'), "
                                   f"COALESCE((SELECT MAX({col.name}) FROM {full}), 1))"))
    print(f"Done: {total} rows copied.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

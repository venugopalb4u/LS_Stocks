import sqlite3

from sqlalchemy import create_engine, inspect


def test_database_url_forms(monkeypatch):
    from app import db
    monkeypatch.setenv("DATABASE_URL", "")
    assert db.database_url().startswith("sqlite:///")
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@ep-x.neon.tech/neondb?sslmode=require")
    assert db.database_url() == "postgresql+psycopg://u:p@ep-x.neon.tech/neondb?sslmode=require"
    monkeypatch.setenv("DATABASE_URL", "postgres://u:p@h/d")
    assert db.database_url() == "postgresql+psycopg://u:p@h/d"
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@h/d")
    assert db.database_url() == "postgresql+psycopg://u:p@h/d"


def test_old_database_is_upgraded(tmp_path, monkeypatch):
    """A database made by an early version gets the new columns without losing its rows."""
    from app import db
    f = tmp_path / "old.db"
    con = sqlite3.connect(f)
    con.executescript("""
        CREATE TABLE users (id INTEGER PRIMARY KEY, username VARCHAR(40), password_hash VARCHAR(200), created_at DATETIME);
        INSERT INTO users (id, username, password_hash) VALUES (1, 'old', 'x');
        CREATE TABLE holdings (id INTEGER PRIMARY KEY, symbol VARCHAR(32));
        CREATE TABLE watchlists (id INTEGER PRIMARY KEY, name VARCHAR(30));
        CREATE TABLE alerts (id INTEGER PRIMARY KEY, symbol VARCHAR(32));
    """)
    con.commit(); con.close()
    eng = create_engine(f"sqlite:///{f}")
    monkeypatch.setattr(db, "engine", eng)
    db._upgrade_schema()
    insp = inspect(eng)
    assert {"role", "plan", "mode", "email", "plan_expires"} <= {c["name"] for c in insp.get_columns("users")}
    for t in ("holdings", "watchlists", "alerts"):
        assert "user" in {c["name"] for c in insp.get_columns(t)}
    assert "market" in {c["name"] for c in insp.get_columns("watchlists")}
    with eng.connect() as c:
        assert c.exec_driver_sql("select username, role, plan from users").one() == ("old", "user", "free")
    db._upgrade_schema()  # running it again changes nothing

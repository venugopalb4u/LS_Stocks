import os
import threading
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text, create_engine, inspect
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

DB_PATH = Path(os.environ.get("STOCKS_DB") or Path(__file__).resolve().parent.parent / "stocks.db")


def database_url() -> str:
    """DATABASE_URL (a Postgres address such as Neon's) when set, else the local SQLite file."""
    from .config import config
    # the environment wins (the server's settings, and the tests set it to "" to force SQLite); else backend/.env
    url = (os.environ["DATABASE_URL"] if "DATABASE_URL" in os.environ else config.database_url).strip()
    if not url:
        return f"sqlite:///{DB_PATH}"
    # providers hand out postgres:// or postgresql://; SQLAlchemy needs the driver named (psycopg 3)
    for old in ("postgres://", "postgresql://"):
        if url.startswith(old):
            return "postgresql+psycopg://" + url[len(old):]
    return url


def database_schema() -> str:
    from .config import config
    return (os.environ["DB_SCHEMA"] if "DB_SCHEMA" in os.environ else config.db_schema).strip()


def make_engine(url: str, schema: str = ""):
    """SQLite for a file address; for Postgres a pooled engine whose tables live in `schema` (created if missing)."""
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False})
    if schema:
        if not schema.replace("_", "").isalnum():
            raise ValueError("DB_SCHEMA may only contain letters, digits and underscores")
        with create_engine(url).begin() as c:
            c.exec_driver_sql(f'CREATE SCHEMA IF NOT EXISTS "{schema}"')
    # Neon (free tier) suspends an idle database and drops its connections: test each one before use and renew them often
    eng = create_engine(url, pool_pre_ping=True, pool_recycle=240, pool_size=5, max_overflow=5)
    # every table goes to / is read from `schema`. (Not a search_path setting: Neon's pooled connections ignore those.)
    return eng.execution_options(schema_translate_map={None: schema}) if schema else eng


DATABASE_URL = database_url()
IS_SQLITE = DATABASE_URL.startswith("sqlite")
engine = make_engine(DATABASE_URL, database_schema())


class Base(DeclarativeBase):
    pass


class User(Base):
    """A person who can sign in. Passwords are stored as scrypt hashes, never as text."""
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(40), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    # profile, kept for contacting the person and (later) for subscriptions; blank on accounts made from the command line
    first_name: Mapped[str] = mapped_column(String(60), default="", server_default="")
    last_name: Mapped[str] = mapped_column(String(60), default="", server_default="")
    mobile: Mapped[str] = mapped_column(String(20), default="", server_default="")
    email: Mapped[str] = mapped_column(String(120), default="", server_default="")
    # role: 'admin' manages accounts and never expires; 'user' needs an active plan
    role: Mapped[str] = mapped_column(String(10), default="user", server_default="user")
    # plan: free (no expiry) | 1m | 3m | 6m | ended. plan_expires is UTC and empty for free
    plan: Mapped[str] = mapped_column(String(10), default="free", server_default="free")
    # education: indicator explanations only, no BUY/SELL, levels, ideas or signal alerts. full: everything
    mode: Mapped[str] = mapped_column(String(10), default="full", server_default="full")
    plan_requested: Mapped[str] = mapped_column(String(10), default="", server_default="")  # plan asked for on the subscribe screen
    payment_ref: Mapped[str] = mapped_column(String(80), default="", server_default="")  # what the person typed as proof of payment
    plan_started: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    plan_expires: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class WatchItem(Base):
    __tablename__ = "watchlist"
    symbol: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), default="")
    added_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class WatchList(Base):
    """A named watchlist. WatchItem holds every tracked stock once; WatchMember says which lists it is in."""
    __tablename__ = "watchlists"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(30))
    # whose list this is (a username). '' = made before sign-in existed; the first account takes those over.
    # A stock's membership in a list (WatchMember) therefore says who is watching it.
    user: Mapped[str] = mapped_column(String(40), default="", server_default="", index=True)
    # which market the list is for: "in" (NSE, MCX, currencies) or "us" (US stocks, on their own page)
    market: Mapped[str] = mapped_column(String(3), default="in", server_default="in")


class WatchMember(Base):
    __tablename__ = "watchlist_members"
    list_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    symbol: Mapped[str] = mapped_column(String(32), primary_key=True)


class Holding(Base):
    """One recorded purchase. Several rows for one stock are several buys."""
    __tablename__ = "holdings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(32), index=True)
    qty: Mapped[int] = mapped_column(Integer)
    price: Mapped[float] = mapped_column(Float)
    bought_on: Mapped[str] = mapped_column(String(10))  # YYYY-MM-DD
    # whose portfolio this is (a username). '' = made before sign-in existed, or with sign-in switched off:
    # the first account created takes those over (see auth.create_user)
    user: Mapped[str] = mapped_column(String(40), default="", server_default="", index=True)


class BrokerConnection(Base):
    """A subscriber's own broker login (the access token is stored encrypted, see userbroker.py). One row per user and broker."""
    __tablename__ = "broker_connections"
    user: Mapped[str] = mapped_column(String(40), primary_key=True)
    broker: Mapped[str] = mapped_column(String(16), primary_key=True)
    token_enc: Mapped[str] = mapped_column(String(2000))
    broker_user: Mapped[str] = mapped_column(String(80), default="", server_default="")
    connected_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    expires_at: Mapped[datetime] = mapped_column(DateTime)  # naive UTC


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    symbol: Mapped[str] = mapped_column(String(32), default="")
    kind: Mapped[str] = mapped_column(String(16))  # signal | earnings | digest | test
    profile: Mapped[str] = mapped_column(String(16), default="")
    action: Mapped[str] = mapped_column(String(16), default="")
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    dedupe_key: Mapped[str] = mapped_column(String(120), default="", index=True)
    delivery: Mapped[str] = mapped_column(Text, default="{}")  # JSON: channel -> sent / skipped / error
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    user: Mapped[str] = mapped_column(String(40), default="", server_default="", index=True)  # who it is for


class KV(Base):
    """Small key/value store: user settings and scheduler/signal state."""
    __tablename__ = "kv"
    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


DEFAULT_US_WATCHLIST = [
    ("AAPL", "Apple Inc."),
    ("MSFT", "Microsoft Corporation"),
    ("NVDA", "NVIDIA Corporation"),
    ("GOOGL", "Alphabet Inc."),
    ("AMZN", "Amazon.com, Inc."),
]

DEFAULT_WATCHLIST = [
    ("RELIANCE.NS", "Reliance Industries"),
    ("TCS.NS", "Tata Consultancy Services"),
    ("HDFCBANK.NS", "HDFC Bank"),
    ("INFY.NS", "Infosys"),
    ("ICICIBANK.NS", "ICICI Bank"),
]


def _upgrade_schema() -> None:
    """Add the columns that newer versions need to a database created by an older one (create_all only makes missing tables).
    Works on SQLite and Postgres; "user" is a reserved word in Postgres, so it is always quoted."""
    schema = None if IS_SQLITE else (database_schema() or None)
    q = f'"{schema}".' if schema else ""
    insp = inspect(engine)
    have = set(insp.get_table_names(schema=schema))

    def cols(table: str) -> set[str]:
        return {c["name"] for c in insp.get_columns(table, schema=schema)} if table in have else set()

    with engine.begin() as c:
        def add(table: str, col: str, ddl: str) -> None:
            c.exec_driver_sql(f'ALTER TABLE {q}{table} ADD COLUMN "{col}" {ddl}')

        # holdings, watchlists and the alert inbox gained an owner (existing rows get '' and go to the first account)
        for table in ("holdings", "watchlists", "alerts"):
            have_cols = cols(table)
            if have_cols and "user" not in have_cols:
                add(table, "user", "VARCHAR(40) NOT NULL DEFAULT ''")
                c.exec_driver_sql(f'CREATE INDEX IF NOT EXISTS ix_{table}_user ON {q}{table} ("user")')
        ucols = cols("users")
        for col, size in (("first_name", 60), ("last_name", 60), ("mobile", 20), ("email", 120)):
            if ucols and col not in ucols:
                add("users", col, f"VARCHAR({size}) NOT NULL DEFAULT ''")
        # accounts that already exist keep free, permanent access
        for col, ddl in (("mode", "VARCHAR(10) NOT NULL DEFAULT 'full'"), ("plan_requested", "VARCHAR(10) NOT NULL DEFAULT ''"),
                         ("payment_ref", "VARCHAR(80) NOT NULL DEFAULT ''"), ("role", "VARCHAR(10) NOT NULL DEFAULT 'user'"),
                         ("plan", "VARCHAR(10) NOT NULL DEFAULT 'free'"), ("plan_started", "TIMESTAMP"), ("plan_expires", "TIMESTAMP")):
            if ucols and col not in ucols:
                add("users", col, ddl)
        # every list that exists is an Indian-market list
        wcols = cols("watchlists")
        if wcols and "market" not in wcols:
            add("watchlists", "market", "VARCHAR(3) NOT NULL DEFAULT 'in'")


def init_db() -> None:
    Base.metadata.create_all(engine)
    _upgrade_schema()
    with Session(engine) as s:
        if s.query(WatchItem).count() == 0:
            s.add_all(WatchItem(symbol=sym, name=name) for sym, name in DEFAULT_WATCHLIST)
            s.commit()
        # a brand-new database starts with the shared ('') lists, which the first account then takes over;
        # with accounts already there, each gets its own on first use (ensure_lists)
        if s.query(WatchList).count() == 0 and s.query(User).count() == 0:
            _seed_lists(s, "")
            s.commit()
        # repeated List 1 / 2 / 3 (see ensure_lists) are folded into the first of each name
        if dedupe_lists(s):
            s.commit()
        # an old database: any stock that is in no list goes to the first shared list
        first = s.query(WatchList).filter(WatchList.user == "").order_by(WatchList.id).first()
        if first:
            listed = {m.symbol for m in s.query(WatchMember)}
            s.add_all(WatchMember(list_id=first.id, symbol=w.symbol) for w in s.query(WatchItem) if w.symbol not in listed)
            s.commit()
        # somebody has to run the place: with no admin yet, the earliest account becomes one
        first_user = s.query(User).order_by(User.id).first()
        if first_user and s.query(User).filter(User.role == "admin").count() == 0:
            first_user.role = "admin"
            s.commit()
        # once only: there is no timed free trial any more. Whoever was on one keeps basic (education) access with no expiry.
        # Recorded in kv so that a later restart never overrides what the admin has since chosen for them
        if not s.get(KV, "trials_to_free"):
            trials = s.query(User).filter(User.plan == "trial", User.role != "admin")
            if not s.get(KV, "trials_to_education"):  # not yet moved to education by the earlier one-time step
                trials.update({"mode": "education"})
            trials.update({"plan": "free", "plan_started": None, "plan_expires": None})
            s.add(KV(key="trials_to_free", value="done"))
            s.commit()
        # an upgrade where accounts already exist: whatever has no owner yet goes to the earliest account
        from .config import config
        owner = s.query(User).order_by(User.id).first()
        if config.auth_required and owner:
            adopt_legacy(s, owner.username)
            s.commit()


def ukey(user: str, key: str) -> str:
    """kv key for one account's own value. '' (sign-in off) keeps the plain key."""
    return f"u:{user}:{key}" if user else key


def _seed_lists(s: Session, user: str, market: str = "in") -> None:
    """Three empty lists, the starter stocks in the first one."""
    lists = [WatchList(name=f"List {i}", user=user, market=market) for i in (1, 2, 3)]
    s.add_all(lists)
    s.flush()
    for sym, name in (DEFAULT_US_WATCHLIST if market == "us" else DEFAULT_WATCHLIST):
        if not s.get(WatchItem, sym):
            s.add(WatchItem(symbol=sym, name=name))
        s.add(WatchMember(list_id=lists[0].id, symbol=sym))


_seed_lock = threading.Lock()


def ensure_lists(user: str, market: str = "in") -> None:
    """Give an account its lists the first time it needs them (Indian ones, and US ones when the US page is first opened).
    The page asks for its lists with several requests at once; without the lock each of them saw "no lists yet" and seeded
    its own List 1 to 3, which is how the same names ended up repeated in the watchlist tabs."""
    with _seed_lock, Session(engine) as s:
        if s.query(WatchList).filter(WatchList.user == user, WatchList.market == market).count() == 0:
            _seed_lists(s, user, market)
            s.commit()


def dedupe_lists(s: Session) -> int:
    """Lists of one account and market must have different names (the app enforces it), so two with the same name are an accident.
    Keep the oldest, move any stocks the others held into it, and remove the rest. Returns how many were removed."""
    seen: dict[tuple, int] = {}
    gone = 0
    for lst in s.query(WatchList).order_by(WatchList.id).all():
        key = (lst.user, lst.market, " ".join(lst.name.split()).lower())
        keep = seen.setdefault(key, lst.id)
        if keep == lst.id:
            continue
        have = {m.symbol for m in s.query(WatchMember).filter(WatchMember.list_id == keep)}
        for m in s.query(WatchMember).filter(WatchMember.list_id == lst.id).all():
            if m.symbol not in have:
                s.add(WatchMember(list_id=keep, symbol=m.symbol))
                have.add(m.symbol)
        s.query(WatchMember).filter(WatchMember.list_id == lst.id).delete()
        s.delete(lst)
        gone += 1
    s.flush()
    return gone


def user_symbols(s: Session, user: str, market: str = "in") -> list[str]:
    """The stocks in this account's lists for one market ("in" by default, "us", or "all"), oldest first."""
    mine = (s.query(WatchMember.symbol).join(WatchList, WatchList.id == WatchMember.list_id)
            .filter(WatchList.user == user))
    if market != "all":
        mine = mine.filter(WatchList.market == market)
    rows = s.query(WatchItem).filter(WatchItem.symbol.in_(mine)).order_by(WatchItem.added_at, WatchItem.symbol)
    return [w.symbol for w in rows]


def list_owners(s: Session) -> list[str]:
    return [r[0] for r in s.query(WatchList.user).distinct().order_by(WatchList.user)]


def adopt_legacy(s: Session, username: str) -> None:
    """Everything made before accounts existed (owner '') becomes this account's: portfolio, watchlists,
    alert inbox, alert settings and the signal memory the scanner keeps."""
    for model in (Holding, WatchList, Alert):
        s.query(model).filter(model.user == "").update({"user": username})
    for row in s.query(KV).filter((KV.key.in_(("settings", "last_digest"))) | KV.key.like("state:%")).all():
        new = ukey(username, row.key)
        if s.get(KV, new):
            s.delete(row)
        else:
            s.add(KV(key=new, value=row.value))
            s.delete(row)


def kv_get(key: str, default: str | None = None) -> str | None:
    with Session(engine) as s:
        row = s.get(KV, key)
        return row.value if row else default


def kv_set(key: str, value: str) -> None:
    with Session(engine) as s:
        row = s.get(KV, key)
        if row:
            row.value = value
        else:
            s.add(KV(key=key, value=value))
        s.commit()

import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

DB_PATH = Path(os.environ.get("STOCKS_DB") or Path(__file__).resolve().parent.parent / "stocks.db")
engine = create_engine(f"sqlite:///{DB_PATH}", connect_args={"check_same_thread": False})


class Base(DeclarativeBase):
    pass


class User(Base):
    """A person who can sign in. Passwords are stored as scrypt hashes, never as text."""
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(40), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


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


class KV(Base):
    """Small key/value store: user settings and scheduler/signal state."""
    __tablename__ = "kv"
    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


DEFAULT_WATCHLIST = [
    ("RELIANCE.NS", "Reliance Industries"),
    ("TCS.NS", "Tata Consultancy Services"),
    ("HDFCBANK.NS", "HDFC Bank"),
    ("INFY.NS", "Infosys"),
    ("ICICIBANK.NS", "ICICI Bank"),
]


def init_db() -> None:
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        if s.query(WatchItem).count() == 0:
            s.add_all(WatchItem(symbol=sym, name=name) for sym, name in DEFAULT_WATCHLIST)
            s.commit()
        # three lists to start with; any stock that is in no list goes to the first one (also upgrades an old database)
        if s.query(WatchList).count() == 0:
            s.add_all(WatchList(name=f"List {i}") for i in (1, 2, 3))
            s.commit()
        first = s.query(WatchList).order_by(WatchList.id).first()
        listed = {m.symbol for m in s.query(WatchMember)}
        s.add_all(WatchMember(list_id=first.id, symbol=w.symbol) for w in s.query(WatchItem) if w.symbol not in listed)
        s.commit()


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

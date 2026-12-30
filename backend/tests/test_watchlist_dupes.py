import threading

from sqlalchemy.orm import Session

from app import db
from app.db import WatchList, WatchMember, engine


def test_ensure_lists_is_safe_when_called_at_once():
    ts = [threading.Thread(target=db.ensure_lists, args=("racer@example.com", "in")) for _ in range(8)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    with Session(engine) as s:
        names = [x.name for x in s.query(WatchList).filter(WatchList.user == "racer@example.com", WatchList.market == "in")]
    assert sorted(names) == ["List 1", "List 2", "List 3"]


def test_dedupe_keeps_the_oldest_and_its_stocks():
    with Session(engine) as s:
        a = WatchList(name="Dup", user="dup@example.com", market="in")
        b = WatchList(name="dup ", user="dup@example.com", market="in")
        other = WatchList(name="Dup", user="dup@example.com", market="us")  # another market: not a duplicate
        s.add_all([a, b, other])
        s.flush()
        s.add_all([WatchMember(list_id=a.id, symbol="AAA.NS"), WatchMember(list_id=b.id, symbol="AAA.NS"), WatchMember(list_id=b.id, symbol="BBB.NS")])
        s.commit()
        ids = (a.id, b.id, other.id)
        assert db.dedupe_lists(s) == 1
        s.commit()
        assert s.get(WatchList, ids[1]) is None and s.get(WatchList, ids[2]) is not None
        assert {m.symbol for m in s.query(WatchMember).filter(WatchMember.list_id == ids[0])} == {"AAA.NS", "BBB.NS"}

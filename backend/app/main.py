import asyncio
import re
import time
from datetime import date, datetime, timedelta
from urllib.parse import quote
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

from concurrent.futures import ThreadPoolExecutor

from . import company as company_mod
from . import events as events_mod
from . import indicators, lesson, market, news as news_mod, sectors
from . import alerts as alerts_mod, auth, backtest, brokers, userbroker, home as home_mod, mcx as mcx_mod, ideas as ideas_mod, options as options_mod, search as search_mod, upstox
from .analysis import analyze
from .portfolio import router as portfolio_router
from .logos import router as logo_router
from .payments import list_payments, router as pay_router
from . import warmup
from .config import config
from .db import Alert, WatchItem, WatchList, WatchMember, engine, ensure_lists, init_db, user_symbols

@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    auth.seed_from_env()
    alerts_mod.attach_loop(asyncio.get_running_loop())
    task = asyncio.create_task(alerts_mod.scheduler())
    warm = asyncio.create_task(warmup.loop())
    yield
    task.cancel()
    warm.cancel()


# the interactive API page cannot send a token, so it exists only when sign-in is switched off (local work)
app = FastAPI(title="LS Stocks API", docs_url=None if config.auth_required else "/api/docs",
              openapi_url=None if config.auth_required else "/api/openapi.json", lifespan=lifespan)
app.include_router(portfolio_router)
app.include_router(logo_router)
app.include_router(pay_router)
# an account whose subscription ended can still see and fix its own account page
ENDED_OK = {"/api/auth/me", "/api/auth/profile", "/api/auth/password", "/api/auth/plans", "/api/auth/subscribe", "/api/auth/request-access",
            "/api/pay/order", "/api/pay/verify"}


# what an education account may not call: everything that gives a verdict, levels to act on, or a list of picks
EDU_BLOCKED = re.compile(r"^/api/(signals|ideas|ipos|results|analysis|backtest|options-signals|portfolio/plan|alerts/(scan|digest)|"
                         r"new-opportunities(/.*)?|stocks/[^/]+/signals)/?$")


@app.middleware("http")
async def require_login(request: Request, call_next):
    """Every /api request needs a signed-in user, except the few public ones (see auth.is_public)."""
    if config.auth_required and not auth.is_public(request.url.path, request.method):
        header = request.headers.get("authorization", "")
        token = header[7:] if header.lower().startswith("bearer ") else None
        if token is None and auth.accepts_query_token(request.url.path, request.method):
            token = request.query_params.get("token")
        user = auth.username_from_token(token)
        if not user:
            return JSONResponse({"detail": "Sign in required"}, status_code=401)
        request.state.user = user
        upstox.use_user(user, userbroker.token_for(user))  # their own Upstox login, if they have connected one, serves this request
        if request.url.path not in ENDED_OK and not auth.has_access(user):
            return JSONResponse({"detail": "Your access has ended", "code": "subscription_ended"}, status_code=402)
        if EDU_BLOCKED.match(request.url.path) and auth.is_education(user):
            return JSONResponse({"detail": "Not available in education mode", "code": "education_mode"}, status_code=403)
        if request.url.path.startswith("/api/ipos") and not auth.is_subscriber(user):
            return JSONResponse({"detail": "The IPO page is for subscribers (a 1, 3 or 6 month plan)", "code": "subscribers_only"}, status_code=403)
    return await call_next(request)


# added after the sign-in check, so it wraps it: even a 401 carries the CORS headers the browser needs
app.add_middleware(
    CORSMiddleware,
    # localhost and capacitor://localhost are the Android app (Capacitor serves its page from http://localhost)
    allow_origins=["http://localhost:5191", "http://127.0.0.1:5191", "http://localhost", "capacitor://localhost",
                   *[o.strip().rstrip("/") for o in config.cors_origins.split(",") if o.strip()]],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _me(request: Request) -> str:
    """The signed-in account making this request ('' when sign-in is switched off)."""
    return getattr(request.state, "user", "")


def _watch_symbols(user: str = "", market: str = "in") -> list[str]:
    for m in (("in", "us") if market == "all" else (market,)):
        ensure_lists(user, m)
    with Session(engine) as s:
        return user_symbols(s, user, market)


@app.get("/api/health")
def health():
    return {"ok": True, "market_open": market.is_market_open(), "live_feed": brokers.label() or False}


# ---------- sign-in ----------
class LoginBody(BaseModel):
    username: str = ""
    password: str = ""


class PasswordBody(BaseModel):
    current: str = ""
    new: str = ""


@app.get("/api/auth/status")
def auth_status():
    """Public: does the app need a sign-in, and is there an account to sign in with."""
    return {"required": config.auth_required, "has_users": auth.has_users(),
            "signup_open": auth.signup_open(), "needs_code": bool(config.signup_code)}


class ForgotBody(BaseModel):
    username: str = ""
    email: str = ""
    code: str = ""
    new_password: str = ""


def _ip(request: Request) -> str:
    return request.client.host if request.client else "?"


@app.post("/api/auth/forgot/hint")
def auth_forgot_hint(body: ForgotBody, request: Request):
    return auth.forgot_hint(body.username, _ip(request))


@app.post("/api/auth/forgot/send")
def auth_forgot_send(body: ForgotBody, request: Request):
    return auth.forgot_send(body.username, body.email, _ip(request))


@app.post("/api/auth/forgot/reset")
def auth_forgot_reset(body: ForgotBody, request: Request):
    return auth.forgot_reset(body.username, body.code, body.new_password, _ip(request))


@app.post("/api/auth/login")
def auth_login(body: LoginBody, request: Request):
    return auth.login(body.username, body.password, request.client.host if request.client else "?")


class ProfileBody(BaseModel):
    first_name: str = ""
    last_name: str = ""
    mobile: str = ""
    email: str = ""


class SignupBody(LoginBody, ProfileBody):
    code: str = ""


@app.post("/api/auth/signup")
def auth_signup(body: SignupBody, request: Request):
    return auth.signup(body.username, body.password, body.code, request.client.host if request.client else "?",
                       body.first_name, body.last_name, body.mobile, body.email)


@app.get("/api/auth/me")
def auth_me(request: Request):
    user = getattr(request.state, "user", "local")
    return auth.get_profile(user) or {"username": user, "first_name": "", "last_name": "", "mobile": "", "email": "", "member_since": ""}


@app.put("/api/auth/profile")
def auth_profile(body: ProfileBody, request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(409, "Sign-in is switched off")
    try:
        return auth.update_profile(user, body.first_name, body.last_name, body.mobile, body.email)
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.get("/api/auth/plans")
def auth_plans():
    return auth.plan_offer()


class SubscribeBody(BaseModel):
    plan: str
    payment_ref: str = ""


@app.post("/api/auth/subscribe")
def auth_subscribe(body: SubscribeBody, request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(409, "Sign-in is switched off")
    try:
        return auth.request_plan(user, body.plan, body.payment_ref)
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.post("/api/auth/request-access")
def auth_request_access(request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(409, "Sign-in is switched off")
    try:
        return auth.request_access(user)
    except ValueError as e:
        raise HTTPException(422, str(e))


def _admin(request: Request) -> str:
    user = getattr(request.state, "user", None)
    if not user or not auth.is_admin(user):
        raise HTTPException(403, "Only an admin can do that")
    return user


class PlanBody(BaseModel):
    plan: str
    extend: bool = False


class RoleBody(BaseModel):
    role: str


@app.get("/api/admin/users")
def admin_users(request: Request, tab: str = "all", q: str = "", page: int = 1, size: int = 20, role: str = ""):
    _admin(request)
    return {"plans": {k: v[0] for k, v in auth.PLANS.items()}, "near_days": auth.NEAR_DAYS, "roles": auth.ROLES,
            **auth.list_users(tab, q, page, size, role)}


@app.get("/api/admin/payments")
def admin_payments(request: Request):
    _admin(request)
    return list_payments()


@app.put("/api/admin/users/{username}/plan")
def admin_plan(username: str, body: PlanBody, request: Request):
    _admin(request)
    try:
        return auth.set_plan(username, body.plan, body.extend)
    except ValueError as e:
        raise HTTPException(404 if "No such" in str(e) else 422, str(e))


class ModeBody(BaseModel):
    mode: str


@app.delete("/api/admin/users/{username}/request")
def admin_dismiss(username: str, request: Request):
    _admin(request)
    try:
        return auth.dismiss_request(username)
    except ValueError as e:
        raise HTTPException(404, str(e))


@app.put("/api/admin/users/{username}/mode")
def admin_mode(username: str, body: ModeBody, request: Request):
    _admin(request)
    try:
        return auth.set_mode(username, body.mode)
    except ValueError as e:
        raise HTTPException(404 if "No such" in str(e) else 422, str(e))


@app.put("/api/admin/users/{username}/role")
def admin_role(username: str, body: RoleBody, request: Request):
    _admin(request)
    try:
        return auth.set_role(username, body.role)
    except ValueError as e:
        raise HTTPException(404 if "No such" in str(e) else 422, str(e))


@app.post("/api/auth/password", status_code=204)
def auth_password(body: PasswordBody, request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(409, "Sign-in is switched off")
    try:
        auth.login(user, body.current, request.client.host if request.client else "?")  # same wrong-password limits as signing in
    except HTTPException as e:
        raise HTTPException(e.status_code, "Current password is wrong" if e.status_code == 401 else e.detail)
    try:
        auth.set_password(user, body.new)
    except ValueError as e:
        raise HTTPException(422, str(e))


async def _ws_allowed(ws: WebSocket) -> bool:
    """WebSockets cannot send headers from a browser, so the token comes as ?token=."""
    if not config.auth_required:
        return True
    user = auth.username_from_token(ws.query_params.get("token"))
    if user and auth.has_access(user):
        return True
    await ws.close(code=4401 if not user else 4402)
    return False


def _ws_user(ws: WebSocket) -> str:
    return (auth.username_from_token(ws.query_params.get("token")) or "") if config.auth_required else ""


# ---------- watchlist ----------
class AddSymbol(BaseModel):
    symbol: str
    list_id: int | None = None
    market: str = "in"  # "us" for the US stocks page


class ListName(BaseModel):
    name: str
    market: str = "in"


def _mk(m: str) -> str:
    if m not in ("in", "us"):
        raise HTTPException(422, "Unknown market")
    return m


@app.get("/api/watchlist")
def get_watchlist(request: Request, market: str = "in"):
    user = _me(request)
    market_ = _mk(market)
    ensure_lists(user, market_)
    with Session(engine) as s:
        mine = user_symbols(s, user, market_)
        names = {w.symbol: w.name for w in s.query(WatchItem).filter(WatchItem.symbol.in_(mine))}
        return [{"symbol": sym, "name": names.get(sym, "")} for sym in mine]


@app.post("/api/watchlist", status_code=201)
def add_to_watchlist(body: AddSymbol, request: Request):
    user = _me(request)
    mk = _mk(body.market)
    ensure_lists(user, mk)
    try:
        symbol = market.normalize_symbol(body.symbol, mk)
    except ValueError as e:
        raise HTTPException(422, str(e))
    with Session(engine) as s:
        lst = s.get(WatchList, body.list_id) if body.list_id else s.query(WatchList).filter(WatchList.user == user, WatchList.market == mk).order_by(WatchList.id).first()
        if not lst or lst.user != user or lst.market != mk:
            raise HTTPException(404, "That watchlist no longer exists")
        list_id, list_name = lst.id, lst.name
        if s.get(WatchMember, (list_id, symbol)):
            raise HTTPException(409, f"{symbol} is already in {list_name}")
        tracked = s.get(WatchItem, symbol) is not None
    if not tracked and market.fetch_history(symbol, "1d").empty:
        raise HTTPException(404, f"No market data found for {symbol}. " + ("Use the US ticker, e.g. AAPL" if mk == "us" else "Use the NSE symbol, e.g. TATAMOTORS"))
    with Session(engine) as s:
        if not tracked:
            s.add(WatchItem(symbol=symbol, name=market.display_name(symbol)))
        s.add(WatchMember(list_id=list_id, symbol=symbol))
        s.commit()
    return {"symbol": symbol}


def _drop_orphans(s: Session, symbols: list[str]) -> None:
    """Stop tracking a stock once it is in no list."""
    s.flush()
    for sym in symbols:
        if not s.query(WatchMember).filter(WatchMember.symbol == sym).first():
            item = s.get(WatchItem, sym)
            if item:
                s.delete(item)


@app.delete("/api/watchlist/{symbol}", status_code=204)
def remove_from_watchlist(symbol: str, request: Request, list_id: int | None = None):
    symbol = symbol.upper()
    user = _me(request)
    with Session(engine) as s:
        if symbol not in user_symbols(s, user, "all"):
            raise HTTPException(404, "Not in watchlist")
        own = [x.id for x in s.query(WatchList).filter(WatchList.user == user)]
        q = s.query(WatchMember).filter(WatchMember.symbol == symbol, WatchMember.list_id.in_(own))
        if list_id is not None:
            q = q.filter(WatchMember.list_id == list_id)
        q.delete(synchronize_session=False)
        _drop_orphans(s, [symbol])
        s.commit()


# ---------- named watchlists ----------
def _list_name(raw: str, s: Session, user: str, own_id: int | None = None, mk: str = "in") -> str:
    name = " ".join(raw.split())
    if not name:
        raise HTTPException(422, "Enter a name for the list")
    if len(name) > 30:
        raise HTTPException(422, "Keep the name to 30 characters or fewer")
    if any(x.name.lower() == name.lower() and x.id != own_id for x in s.query(WatchList).filter(WatchList.user == user, WatchList.market == mk)):
        raise HTTPException(422, f"You already have a list called {name}")
    return name


@app.get("/api/lists")
def get_lists(request: Request, market: str = "in"):
    user = _me(request)
    mk = _mk(market)
    ensure_lists(user, mk)
    with Session(engine) as s:
        mine = s.query(WatchList).filter(WatchList.user == user, WatchList.market == mk).order_by(WatchList.id).all()
        members = s.query(WatchMember).filter(WatchMember.list_id.in_([x.id for x in mine])).all()
        return [{"id": x.id, "name": x.name, "symbols": [m.symbol for m in members if m.list_id == x.id]} for x in mine]


@app.post("/api/lists", status_code=201)
def create_list(body: ListName, request: Request):
    user = _me(request)
    mk = _mk(body.market)
    ensure_lists(user, mk)
    with Session(engine) as s:
        if s.query(WatchList).filter(WatchList.user == user, WatchList.market == mk).count() >= 10:
            raise HTTPException(422, "You can have up to 10 watchlists")
        lst = WatchList(name=_list_name(body.name, s, user, None, mk), user=user, market=mk)
        s.add(lst)
        s.commit()
        return {"id": lst.id, "name": lst.name, "symbols": []}


@app.put("/api/lists/{list_id}", status_code=204)
def rename_list(list_id: int, body: ListName, request: Request):
    user = _me(request)
    with Session(engine) as s:
        lst = s.get(WatchList, list_id)
        if not lst or lst.user != user:
            raise HTTPException(404, "That watchlist no longer exists")
        lst.name = _list_name(body.name, s, user, list_id, lst.market)
        s.commit()


@app.delete("/api/lists/{list_id}", status_code=204)
def delete_list(list_id: int, request: Request):
    user = _me(request)
    with Session(engine) as s:
        lst = s.get(WatchList, list_id)
        if not lst or lst.user != user:
            raise HTTPException(404, "That watchlist no longer exists")
        if s.query(WatchList).filter(WatchList.user == user, WatchList.market == lst.market).count() <= 1:
            raise HTTPException(422, "Keep at least one watchlist")
        syms = [m.symbol for m in s.query(WatchMember).filter(WatchMember.list_id == list_id)]
        s.query(WatchMember).filter(WatchMember.list_id == list_id).delete()
        s.delete(lst)
        _drop_orphans(s, syms)
        s.commit()


INDEX_TICKERS = ["^NSEI", "^NSEBANK"]


# ---------- quotes ----------
@app.get("/api/quotes")
def quotes(request: Request, symbols: str | None = None):
    syms = [x for x in symbols.split(",") if x] if symbols else _watch_symbols(_me(request))
    return {"market_open": market.is_market_open(), "quotes": market.fetch_quotes(syms)}


@app.websocket("/ws/quotes")
async def ws_quotes(ws: WebSocket):
    """Pushes watchlist quotes every few seconds (faster while the market is open)."""
    if not await _ws_allowed(ws):
        return
    await ws.accept()
    loop = asyncio.get_running_loop()
    user = _ws_user(ws)
    try:
        while True:
            syms = await loop.run_in_executor(None, _watch_symbols, user, "all")
            syms = syms + [i for i in INDEX_TICKERS if i not in syms]
            data = await loop.run_in_executor(None, upstox.call_as, user, market.fetch_quotes, syms)
            open_ = market.is_market_open()
            mine = bool(userbroker.token_for(user))
            await ws.send_json({"market_open": open_, "live_feed": ("Your Upstox" if mine else brokers.label()) or False, "us_open": market.is_us_open(), "quotes": data})
            busy = open_ or (mcx_mod.is_open() and any(mcx_mod.is_mcx(s) for s in syms)) or (market.is_us_open() and any(market.is_us_symbol(s) for s in syms))  # MCX and the US trade after NSE closes
            await asyncio.sleep((1 if (mine or brokers.active()) else 5) if busy else 30)
    except (WebSocketDisconnect, RuntimeError):
        return


@app.get("/api/home")
def home(request: Request):
    return home_mod.build(set(_watch_symbols(_me(request))))


# ---------- candles + indicators ----------
@app.get("/api/stocks/{symbol}/candles")
def candles(symbol: str, interval: str = Query("1d")):
    if interval not in market.INTERVALS:
        raise HTTPException(422, f"interval must be one of {', '.join(market.INTERVALS)}")
    symbol = symbol.upper()
    df = market.fetch_history(symbol, interval)
    if df.empty:
        raise HTTPException(404, f"No data for {symbol}")

    # Lightweight Charts draws UTC; shift to IST wall-clock so the axis shows Indian time.
    if market.is_us_symbol(symbol):  # US stocks on New York wall-clock time, so a session (9:30 to 16:00) is one day
        times = [int(ts.timestamp()) + int(ts.astimezone(market.NY).utcoffset().total_seconds()) for ts in df.index]
    else:
        times = [int(ts.timestamp()) + 19800 for ts in df.index]
    ind = indicators.compute_all(df)

    pivots = None
    hlc = market.previous_session_hlc(symbol)
    if hlc:
        h, l, c, day = hlc
        pivots = {"based_on": day, "levels": indicators.pivot_levels(h, l, c)}

    return {
        "symbol": symbol,
        "interval": interval,
        "time": times,
        "open": [round(float(v), 2) for v in df["open"]],
        "high": [round(float(v), 2) for v in df["high"]],
        "low": [round(float(v), 2) for v in df["low"]],
        "close": [round(float(v), 2) for v in df["close"]],
        "volume": [int(v) for v in df["volume"]],
        "indicators": ind,
        "pivots": pivots,
    }


# ---------- news, events, sector ----------
@app.get("/api/stocks/{symbol}/news")
def stock_news(symbol: str):
    symbol = symbol.upper()
    items = news_mod.fetch_news(symbol, market.get_profile(symbol)["name"])
    return {"summary": news_mod.aggregate_sentiment(items), "items": items}


@app.get("/api/stocks/{symbol}/chart-events")
def stock_chart_events(symbol: str):
    return events_mod.chart_events(symbol.upper())


@app.get("/api/stocks/{symbol}/events")
def stock_events(symbol: str):
    return events_mod.fetch_events(symbol.upper())


@app.get("/api/stocks/{symbol}/company")
def stock_company(symbol: str):
    """Profile, shareholding, three years of results, rating and growth read for the Company popup."""
    return company_mod.get_company(symbol.upper())


@app.get("/api/stocks/{symbol}/sector")
def stock_sector(symbol: str):
    return sectors.stock_vs_sector(symbol.upper())


@app.get("/api/sector-stocks")
def sector_stocks(index: str = Query(...)):
    """The stocks in one sector index with today's change, best first."""
    if index not in sectors.SECTORS:
        raise HTTPException(404, "Unknown sector")
    return sectors.sector_stocks(index)


@app.get("/api/sectors")
def sector_overview():
    return sectors.overview()


# ---------- signals ----------
@app.get("/api/stocks/{symbol}/lesson")
def stock_lesson(symbol: str):
    """Plain explanations of each indicator and its current reading (no verdict). Used by education accounts."""
    symbol = symbol.upper()
    df = market.fetch_history(symbol, "1d")
    if df.empty:
        raise HTTPException(404, f"No data for {symbol}")
    return {"symbol": symbol, "name": market.display_name(symbol), "items": lesson.lessons(df)}


@app.get("/api/stocks/{symbol}/signals")
def stock_signals(symbol: str):
    return analyze(symbol.upper())


@app.get("/api/signals")
def watchlist_signals(request: Request):
    """Compact ranked view of the whole watchlist: the 'where is the opportunity' table."""
    syms = _watch_symbols(_me(request))

    def one(sym):
        try:
            a = analyze(sym)
        except Exception as e:  # noqa: BLE001 - one bad symbol shouldn't break the table
            return {"symbol": sym, "error": str(getattr(e, "detail", e))}
        nxt = next((e for e in a["events"] if e["days_until"] >= 0), None)
        return {"symbol": sym, "name": a["name"], "swing": a["swing"], "long_term": a["long_term"],
                "sector": a["sector"]["sector"], "news": a["news"], "next_event": nxt}

    with ThreadPoolExecutor(4) as pool:
        rows = list(pool.map(one, syms))
    rows.sort(key=lambda r: -abs(r["swing"]["score"]) if "swing" in r else 0)
    return rows


@app.get("/api/ideas")
def trade_ideas(request: Request):
    """Swing ideas over a universe of liquid stocks, as Entry / Stop-loss / Target cards. Each card says if it is already in the watchlist."""
    mine = set(_watch_symbols(_me(request)))
    from . import newopps
    return [{**c, "swing": newopps.swing_view(c["symbol"]), "in_watchlist": c["symbol"] in mine} for c in ideas_mod.scan()]


@app.get("/api/results")
def results_calendar(month: str = Query(..., pattern=r"^\d{4}-(0[1-9]|1[0-2])$")):
    """Quarterly results due in a month: NSE-confirmed dates, tentative ones from Yahoo, expectations and dividends."""
    from . import results
    try:
        return results.snapshot(month)
    except RuntimeError as e:
        raise HTTPException(502, str(e))


@app.get("/api/market-pulse")
def market_pulse():
    """Home page strip: market open tomorrow?, the last two Nifty sessions, FII (5 days) and DII (3 days) net buying / selling."""
    from . import pulse
    try:
        return pulse.snapshot()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, str(e))


@app.get("/api/portfolio/broker")
def portfolio_from_broker():
    """The subscriber's own broker holdings (read-only), separate from the portfolio kept in the app."""
    from . import brokerportfolio
    try:
        return brokerportfolio.holdings()
    except PermissionError as e:
        return {"connected": False, "rows": [], "totals": None, "error": str(e)}
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Upstox did not answer: {str(e)[:150]}")


@app.get("/api/ipos")
def ipo_list():
    """IPOs open now, upcoming, waiting to list, and listed in the last year with their listing gain and return since. Subscribers and admins only."""
    from . import ipos
    try:
        return ipos.snapshot()
    except RuntimeError as e:
        raise HTTPException(502, str(e))


@app.get("/api/stocks/{symbol}/who-traded")
def who_traded(symbol: str, day: str = Query(..., alias="date", max_length=10)):
    """Who was behind a day's volume, as far as NSE says: named bulk and block deal clients, delivery %, company news and promoter holding."""
    from . import whotraded
    try:
        sym = market.normalize_symbol(symbol)
        d = datetime.strptime(day, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Give an NSE symbol and a date as YYYY-MM-DD")
    bse = sym.endswith(".BO")
    if bse:  # a BSE share: the same company's NSE listing carries the public deal data
        from . import upstox
        nse = upstox.nse_symbol_for_bse(sym[:-3])
        if not nse:
            raise HTTPException(400, "This share is listed on BSE only, and BSE does not publish a client-wise deal list we can read")
        sym = nse + ".NS"
    if not sym.endswith(".NS") or sym.startswith("^"):
        raise HTTPException(400, "Deal data exists for NSE stocks only")
    if d > date.today() or d < date.today() - timedelta(days=370):
        raise HTTPException(400, "NSE's deal lookup covers the last year")
    out = whotraded.who_traded(sym, d)
    return {**out, "via_nse": sym} if bse else out


@app.get("/api/fii-deals")
def fii_deals(who: str = Query("fii")):
    """Large deals by foreign funds from NSE's bulk and block deal files, per day (latest first). Approximate: funds are recognised by name."""
    from . import fiideals
    return fiideals.deals(who="dii" if who == "dii" else "fii")


@app.get("/api/ratings")
def broker_ratings():
    """Recent brokerage ratings (Buy / Hold / Sell with target and upside) read from news headlines."""
    from . import ratings
    return {"items": ratings.latest(), "brokers": [b for b, _ in ratings.BROKERS]}


@app.get("/api/stocks/{symbol}/ratings")
def stock_ratings(symbol: str):
    """Brokerage calls on one stock from its recent news, with a Buy / Hold / Sell count and the average target."""
    from . import ratings
    return ratings.for_symbol(symbol, market.get_profile(symbol)["name"])


@app.get("/api/new-opportunities")
def new_opportunities(request: Request):
    """Per-stock measurements (trend, swing levels, volume, RSI, MACD) for the New opportunity page, which filters them."""
    from . import newopps
    mine = set(_watch_symbols(_me(request)))
    return [{**r, "in_watchlist": r["symbol"] in mine} for r in newopps.scan(sorted(mine))]


@app.get("/api/new-opportunities/news")
def new_opportunities_news(symbols: str = Query("")):
    """Recent headlines and their tone for up to 60 of the listed stocks (comma separated)."""
    from . import newopps
    syms = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    return newopps.news_check(syms)


@app.get("/api/new-opportunities/results")
def new_opportunities_results(symbols: str = Query("")):
    """Next results date for up to 60 of the listed stocks (comma separated), so the page can warn before a buy."""
    from . import newopps
    return newopps.results_dates([s.strip().upper() for s in symbols.split(",") if s.strip()])


@app.get("/api/analysis")
def stock_analysis(symbols: str = Query("")):
    """The buy checklist, verdict and sell triggers for up to 40 stocks (comma separated). Used by the buy popup and the Portfolio alerts."""
    from . import newopps
    return newopps.analyse([s.strip().upper() for s in symbols.split(",") if s.strip()])


# ---------- alerts ----------
@app.get("/api/alerts")
def list_alerts(request: Request, limit: int = 100):
    user = _me(request)
    with Session(engine) as db:
        mine = db.query(Alert).filter(Alert.user == user)
        if auth.is_education(user):  # signals from a time with full access stay out of sight
            mine = mine.filter(Alert.kind.notin_(alerts_mod.SIGNAL_KINDS))
        rows = mine.order_by(Alert.id.desc()).limit(min(limit, 500)).all()
        unread = mine.filter(Alert.is_read == False).count()  # noqa: E712
        return {"unread": unread, "items": [alerts_mod.to_dict(a) for a in rows]}


class PriceAlertBody(BaseModel):
    symbol: str
    price: float
    tol: float = 0
    note: str = ""
    side: str = ""  # "hh" / "hl": tied to a swing level, see pricealerts.py
    pct: float = 0
    ref: float = 0
    ref_date: str = ""
    follow: bool = False
    mult: float = 2.5
    tol_auto: bool = False


@app.get("/api/price-alerts")
async def price_alerts_list(request: Request):
    from . import pricealerts
    user = _me(request)
    items = await asyncio.get_running_loop().run_in_executor(None, pricealerts.check, user)
    return pricealerts.public(items)


@app.post("/api/price-alerts")
def price_alerts_add(body: PriceAlertBody, request: Request):
    from . import pricealerts
    try:
        item = pricealerts.add(_me(request), **body.model_dump())
    except ValueError as e:
        raise HTTPException(400, str(e))
    return item


@app.delete("/api/price-alerts/{item_id}", status_code=204)
def price_alerts_delete(item_id: str, request: Request):
    from . import pricealerts
    if not pricealerts.remove(_me(request), item_id):
        raise HTTPException(404, "Reminder not found")


@app.post("/api/price-alerts/{item_id}/rearm", status_code=204)
def price_alerts_rearm(item_id: str, request: Request):
    from . import pricealerts
    if not pricealerts.rearm(_me(request), item_id):
        raise HTTPException(404, "Reminder not found")


@app.post("/api/alerts/read", status_code=204)
def mark_all_read(request: Request):
    with Session(engine) as db:
        db.query(Alert).filter(Alert.user == _me(request), Alert.is_read == False).update({Alert.is_read: True})  # noqa: E712
        db.commit()


@app.post("/api/alerts/scan")
async def scan_now(request: Request):
    created = await asyncio.get_running_loop().run_in_executor(None, alerts_mod.scan_all, _me(request))
    return {"created": len(created)}


@app.post("/api/alerts/digest")
async def digest_now(request: Request):
    user = _me(request)
    title, body = await asyncio.get_running_loop().run_in_executor(None, alerts_mod.build_digest, user)
    return alerts_mod.create_alert("digest", title, body, user=user)


@app.post("/api/alerts/test/{channel}")
def test_channel(channel: str, request: Request):
    if channel not in ("inapp", "email", "whatsapp"):
        raise HTTPException(404, "Unknown channel")
    user = _me(request)
    s = alerts_mod.load_settings(user)
    if channel == "email" and not s["email_to"]:
        raise HTTPException(422, "Save an email address first")
    if channel == "whatsapp" and not s["whatsapp_to"]:
        raise HTTPException(422, "Save a WhatsApp number first")
    a = alerts_mod.create_alert("test", "LS Stocks test alert", "If you can read this, alerts are working.",
                                settings=s, force_channels=() if channel == "inapp" else (channel,), user=user)
    result = a["delivery"].get(channel, "sent") if a else "sent"
    if result.startswith("error"):
        raise HTTPException(400, result[7:].strip())
    return {"result": "sent"}


@app.websocket("/ws/alerts")
async def ws_alerts(ws: WebSocket):
    if not await _ws_allowed(ws):
        return
    await ws.accept()
    q = alerts_mod.listen(_ws_user(ws))
    try:
        while True:
            await ws.send_json(await q.get())
    except (WebSocketDisconnect, RuntimeError):
        return
    finally:
        alerts_mod.unlisten(q)


# ---------- settings ----------
def _settings_payload(s: dict) -> dict:
    return {"settings": s, "ready": {"email": bool(config.smtp_host and config.smtp_user and config.smtp_password),
                                     "whatsapp": bool(config.whatsapp_token and config.whatsapp_phone_id),
                                     "whatsapp_template": bool(config.whatsapp_template)}}


@app.get("/api/settings")
def get_settings(request: Request):
    return _settings_payload(alerts_mod.load_settings(_me(request)))


@app.put("/api/settings")
def put_settings(body: dict, request: Request):
    clean, errors = alerts_mod.validate_settings(body)
    if errors:
        raise HTTPException(422, {"errors": errors})
    alerts_mod.save_settings(clean, _me(request))
    return _settings_payload(clean)


# ---------- symbol autocomplete ----------
@app.get("/api/search")
def search_stocks(q: str = Query("", max_length=40), market: str = "in"):
    try:
        return search_mod.search_us(q) if market == "us" else search_mod.search(q)
    except Exception:  # noqa: BLE001 - the list could not be downloaded; the UI falls back to typing a symbol
        return []


# ---------- brokers (Upstox / Angel One / Fyers) ----------
@app.get("/api/brokers")
def brokers_status():
    act = brokers.active()
    return {"active": act.NAME if act else None, "brokers": brokers.statuses()}


def _broker_admin(request: Request) -> None:
    """The broker session is shared by everyone, so only an admin may log in, switch or disconnect it."""
    if config.auth_required:
        _admin(request)


def _broker(name: str):
    try:
        return brokers.get(name)
    except KeyError:
        raise HTTPException(404, "Unknown broker")


_login_started: dict[str, float] = {}  # broker -> until when a callback from it is accepted


@app.get("/api/brokers/{name}/login")
def broker_login(name: str, request: Request):
    _broker_admin(request)
    b = _broker(name)
    if not b.configured():
        raise HTTPException(422, f"Add {b.status()['needs']} to backend/.env, then restart the API")
    _login_started[name] = time.time() + 600
    return RedirectResponse(b.login_url())


@app.get("/api/brokers/{name}/callback")
def broker_callback(name: str, request: Request):
    b = _broker(name)
    params = dict(request.query_params)
    mine = userbroker.finish_login(params.get("state")) if name == "upstox" else None
    if mine:  # a subscriber connecting their own account: their token is saved for them alone
        try:
            if params.get("error"):
                raise RuntimeError(params.get("error_description") or params["error"])
            if not params.get("code"):
                raise RuntimeError("Upstox did not return a login code")
            body = upstox.exchange(params["code"])
            userbroker.save(mine, body["access_token"], body.get("user_name") or body.get("user_id") or "", upstox.next_expiry())
        except Exception as e:  # noqa: BLE001
            return RedirectResponse(f"{config.web_url}/?broker_error={quote(str(e)[:150])}&broker={name}")
        return RedirectResponse(f"{config.web_url}/?broker_connected={name}&mine=1")
    # the broker's website cannot send a token, so only a login that a signed-in user started a moment ago is accepted
    if config.auth_required and _login_started.pop(name, 0) < time.time():
        return RedirectResponse(f"{config.web_url}/?broker_error={quote('Start the login from LS Stocks (Settings or the broker menu) and finish it within 10 minutes')}&broker={name}")
    try:
        if params.get("error"):
            raise RuntimeError(params.get("error_description") or params["error"])
        b.complete_login(params)
    except Exception as e:  # noqa: BLE001
        return RedirectResponse(f"{config.web_url}/?broker_error={quote(str(e)[:150])}&broker={name}")
    brokers.prefer(name)  # a fresh login becomes the one in use
    market._cache.clear()
    return RedirectResponse(f"{config.web_url}/?broker_connected={name}")


# ---- a subscriber's own broker login (Upstox): their token serves their requests only ----
def _can_connect(request: Request) -> bool:
    u = _me(request)
    return bool(u) and auth.is_subscriber(u)


@app.get("/api/me/broker")
def my_broker(request: Request):
    u = _me(request)
    return {**userbroker.info(u), "broker": "upstox", "label": "Upstox", "configured": upstox.configured() and bool(config.upstox_api_key and config.upstox_api_secret),
            "allowed": _can_connect(request), "signed_in": bool(u),
            "redirect_uri": config.redirect_uri("upstox") if (not config.auth_required or auth.is_admin(u)) else ""}


@app.get("/api/me/broker/login")
def my_broker_login(request: Request):
    if not _me(request):
        raise HTTPException(401, "Sign in first")
    if not _can_connect(request):
        raise HTTPException(403, "Connecting your own broker is for subscribers. Ask the admin to enable it for your account.")
    if not (config.upstox_api_key and config.upstox_api_secret):
        raise HTTPException(422, "Upstox login is not set up on this server yet")
    return {"url": upstox.login_url(userbroker.start_login(_me(request)))}


@app.delete("/api/me/broker", status_code=204)
def my_broker_disconnect(request: Request):
    userbroker.disconnect(_me(request))
    market._cache.clear()


@app.get("/api/admin/broker-connections")
def broker_connections(request: Request):
    _broker_admin(request)
    return userbroker.all_connections()


@app.delete("/api/admin/broker-connections/{user}", status_code=204)
def broker_connection_remove(user: str, request: Request):
    _broker_admin(request)
    userbroker.disconnect(user)


@app.post("/api/brokers/{name}/use", status_code=204)
def broker_use(name: str, request: Request):
    _broker_admin(request)
    b = _broker(name)
    if not b.connected():
        raise HTTPException(409, f"{b.LABEL} is not connected. Log in first.")
    brokers.prefer(name)
    market._cache.clear()


@app.post("/api/brokers/{name}/disconnect", status_code=204)
def broker_disconnect(name: str, request: Request):
    _broker_admin(request)
    _broker(name).disconnect()
    market._cache.clear()


# ---------- backtest ----------
@app.post("/api/backtest")
async def run_backtest(body: dict, request: Request):
    errors: dict[str, str] = {}

    def num(key, default, lo, hi, kind=float, msg=None):
        raw = body.get(key, default)
        try:
            v = kind(raw)
        except (TypeError, ValueError):
            errors[key] = "Enter a number"
            return default
        if not lo <= v <= hi:
            errors[key] = msg or f"Must be between {lo} and {hi}"
        return v

    p = backtest.Params(
        years=num("years", 3, 1, 10, int),
        threshold=num("threshold", backtest.Params.threshold, 0.05, 0.9),
        min_rr=num("min_rr", backtest.Params.min_rr, 0.5, 5),
        max_hold=num("max_hold", 15, 2, 60, int),
        cost_pct=num("cost_pct", 0.15, 0, 1.5),
    )
    w = body.get("weights")
    if w:
        try:
            w = {k: float(w[k]) for k in backtest.signals.SWING_WEIGHTS}
            if any(v < 0 for v in w.values()) or sum(w.values()) <= 0:
                raise ValueError
            p.weights = w
        except (KeyError, TypeError, ValueError):
            errors["weights"] = "Every weight must be a number of 0 or more, and not all zero"
    symbols = [market.normalize_symbol(x) for x in (body.get("symbols") or _watch_symbols(_me(request)))]
    if not symbols:
        errors["symbols"] = "Add stocks to your watchlist first"
    elif len(symbols) > 25:
        errors["symbols"] = "Test at most 25 stocks at a time"
    if errors:
        raise HTTPException(422, {"errors": errors})

    def work():
        frames = {s: market.fetch_range_daily(s, p.years) for s in symbols}
        secs = {}
        for s in symbols:
            idx = sectors.sector_index_for(s)
            sec = market.fetch_range_daily(idx, p.years)
            secs[s] = sec["close"] if not sec.empty else None
        return backtest.run(frames, secs, p)

    return await asyncio.get_running_loop().run_in_executor(None, work)


# ---------- options / OI ----------
def _price_change(symbol: str):
    q = market.fetch_quotes([symbol])[0]
    return q.get("change_pct") if q.get("ok") else None


@app.get("/api/options/{symbol}/expiries")
def option_expiries(symbol: str):
    try:
        return options_mod.fetch_expiries(symbol.upper())
    except options_mod.OptionsUnavailable as e:
        raise HTTPException(409, str(e))


@app.get("/api/options/{symbol}/chain")
def option_chain(symbol: str, request: Request, expiry: str | None = None):
    symbol = symbol.upper()
    try:
        expiry = expiry or options_mod.fetch_expiries(symbol)[0]
        chain = options_mod.fetch_chain(symbol, expiry)
    except options_mod.OptionsUnavailable as e:
        raise HTTPException(409, str(e))
    analysis = options_mod.oi_signals(chain, _price_change(symbol))
    if auth.is_education(_me(request)):
        analysis = {**analysis, "signal": None}  # open interest figures stay; the bullish/bearish verdict does not
    return {"symbol": symbol, "expiry": expiry, "rows": options_mod.table_rows(chain), "analysis": analysis}


@app.get("/api/options-signals")
def watchlist_option_signals(request: Request):
    """OI signal for every watchlist stock that has options (nearest expiry). Empty when Upstox is not connected."""
    if not upstox.connected():
        return {"connected": False, "items": {}}

    def one(sym):
        try:
            exp = options_mod.fetch_expiries(sym)[0]
            a = options_mod.oi_signals(options_mod.fetch_chain(sym, exp), _price_change(sym))
            return sym, {"expiry": exp, "label": a["signal"]["label"], "score": a["signal"]["score"], "pcr": a["pcr"],
                         "support": a["support"], "resistance": a["resistance"], "max_pain": a["max_pain"],
                         "buildup": a["buildup"]}
        except options_mod.OptionsUnavailable:
            return sym, None

    with ThreadPoolExecutor(4) as pool:
        return {"connected": True, "items": dict(pool.map(one, _watch_symbols(_me(request))))}

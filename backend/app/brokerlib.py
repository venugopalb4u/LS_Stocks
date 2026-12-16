"""Small helpers shared by the broker modules: a per-broker token file that expires at the next 03:30 IST."""
import json
from datetime import datetime, timedelta
from pathlib import Path

from .config import DATA_DIR
from .market import IST

# Yahoo index symbol -> plain index name; each broker maps the name to its own instrument id/symbol
INDEX_NAMES = {"^NSEI": "Nifty 50", "^NSEBANK": "Nifty Bank", "^CNXIT": "Nifty IT", "^CNXAUTO": "Nifty Auto",
               "^CNXPHARMA": "Nifty Pharma", "^CNXFMCG": "Nifty FMCG", "^CNXMETAL": "Nifty Metal",
               "^CNXENERGY": "Nifty Energy", "^CNXREALTY": "Nifty Realty", "^CNXINFRA": "Nifty Infra",
               "^CNXPSE": "Nifty PSE", "^NSMIDCP": "Nifty Next 50", "NIFTY_FIN_SERVICE.NS": "Nifty Fin Service"}


def next_expiry(now: datetime | None = None) -> datetime:
    now = (now or datetime.now(IST)).astimezone(IST)
    exp = now.replace(hour=3, minute=30, second=0, microsecond=0)
    return exp if now < exp else exp + timedelta(days=1)


class TokenStore:
    def __init__(self, name: str):
        self.path: Path = DATA_DIR / f"{name}_token.json"

    def save(self, **fields) -> None:
        self.path.write_text(json.dumps({**fields, "expires_at": next_expiry().isoformat()}))

    def load(self) -> dict | None:
        try:
            t = json.loads(self.path.read_text())
        except (FileNotFoundError, ValueError):
            return None
        if datetime.fromisoformat(t["expires_at"]) <= datetime.now(IST):
            return None
        return t

    def clear(self) -> None:
        self.path.unlink(missing_ok=True)

    def saved_at(self) -> float:
        try:
            return self.path.stat().st_mtime
        except FileNotFoundError:
            return 0.0

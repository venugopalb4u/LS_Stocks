"""Create or reset an account from the command line:

    python -m app.users create <username>
    python -m app.users password <username>
    python -m app.users plan <username> <free|1m|3m|6m|ended> [extend]
    python -m app.users admin <username>
    python -m app.users user <username>
"""
import getpass
import sys

from . import auth
from .db import init_db


def main() -> int:
    if len(sys.argv) >= 3 and sys.argv[1] in ("plan", "admin", "user"):
        init_db()
        try:
            if sys.argv[1] == "plan":
                p = auth.set_plan(sys.argv[2].strip().lower(), sys.argv[3] if len(sys.argv) > 3 else "", "extend" in sys.argv[4:])
            else:
                p = auth.set_role(sys.argv[2].strip().lower(), sys.argv[1])
        except ValueError as e:
            print(e)
            return 1
        print(f"{p['username']}: {p['role']}, {p['subscription']['label']}, expires {p['subscription']['expires_at'] or 'never'}")
        return 0
    if len(sys.argv) != 3 or sys.argv[1] not in ("create", "password"):
        print(__doc__)
        return 2
    init_db()
    name = sys.argv[2].strip().lower()
    pw = getpass.getpass("Password (min 8 characters): ")
    if pw != getpass.getpass("Type it again: "):
        print("The two passwords differ.")
        return 1
    try:
        (auth.create_user if sys.argv[1] == "create" else auth.set_password)(name, pw)
    except ValueError as e:
        print(e)
        return 1
    print(f"Done: {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

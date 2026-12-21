"""Create or reset an account from the command line:

    python -m app.users create <username>
    python -m app.users password <username>
"""
import getpass
import sys

from . import auth
from .db import init_db


def main() -> int:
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

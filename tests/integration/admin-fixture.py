import os

from app.db.session import SessionLocal
from app.models import Account, AccountRole


def main() -> None:
    password = os.environ.get("TEST_ADMIN_PASSWORD", "")
    if len(password) < 16:
        raise SystemExit("TEST_ADMIN_PASSWORD debe contener al menos 16 caracteres.")
    email = "admin-verification@example.test"
    with SessionLocal() as session:
        account = session.query(Account).filter_by(email=email).one_or_none()
        if account is None:
            account = Account(email=email, full_name="Administrador de verificación", role=AccountRole.ADMIN)
            account.set_password(password)
            session.add(account)
        else:
            account.role = AccountRole.ADMIN
            account.set_password(password)
        session.commit()


if __name__ == "__main__":
    main()

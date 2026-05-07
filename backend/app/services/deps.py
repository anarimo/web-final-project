from datetime import datetime, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models import OnlineStatus, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
    )
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        sub = payload.get("sub")
        if not sub:
            raise credentials_exception
    except JWTError as exc:
        raise credentials_exception from exc

    user = db.scalar(select(User).where(User.id == int(sub)))
    if not user:
        raise credentials_exception
    return user


def mark_user_online(db: Session, user: User):
    user.online_status = OnlineStatus.online
    user.last_seen = datetime.now(timezone.utc)
    db.add(user)
    db.commit()


def mark_user_offline(db: Session, user: User):
    user.online_status = OnlineStatus.offline
    user.last_seen = datetime.now(timezone.utc)
    db.add(user)
    db.commit()

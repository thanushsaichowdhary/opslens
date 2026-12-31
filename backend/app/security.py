import hashlib
import re

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.database.models import Device


def hash_agent_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def authenticate_agent(authorization: str | None, db: Session) -> Device:
    if not authorization:
        raise HTTPException(
            status_code=401,
            detail="Agent token is required",
            headers={"WWW-Authenticate": "Bearer"}
        )

    scheme, separator, token = authorization.partition(" ")
    if (
        scheme.lower() != "bearer"
        or not separator
        or re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token) is None
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid agent token",
            headers={"WWW-Authenticate": "Bearer"}
        )

    device = (
        db.query(Device)
        .filter(Device.agent_token_hash == hash_agent_token(token))
        .first()
    )
    if device is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid agent token",
            headers={"WWW-Authenticate": "Bearer"}
        )
    return device

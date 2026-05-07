import os
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models import User
from app.schemas.common import UserPublic
from app.services.deps import get_current_user

router = APIRouter(prefix="/users", tags=["users"])


_AVATAR_EXT_TO_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".heic": "image/heic",
    ".heif": "image/heif",
}


def _effective_avatar_content_type(file: UploadFile, safe_filename: str) -> str:
    raw = (file.content_type or "").strip()
    rl = raw.lower()
    if raw and rl not in ("application/octet-stream", "application/x-msdownload"):
        return raw
    guessed = _AVATAR_EXT_TO_MIME.get(Path(safe_filename).suffix.lower())
    return guessed or raw or "application/octet-stream"


@router.get("/me", response_model=UserPublic)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("", response_model=list[UserPublic])
def search_users(
    q: str = Query("", min_length=1),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        select(User)
        .where(
            User.id != current_user.id,
            or_(
                User.username.ilike(f"%{q}%"),
                User.display_name.ilike(f"%{q}%"),
                User.email.ilike(f"%{q}%"),
            ),
        )
        .limit(20)
    )
    return db.scalars(query).all()


@router.patch("/me", response_model=UserPublic)
def update_me(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    allowed = {"display_name", "bio", "status_text", "username"}
    for key, value in payload.items():
        if key in allowed:
            setattr(current_user, key, value)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/me/avatar", response_model=UserPublic)
async def upload_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "avatar")
    data = await file.read()
    max_bytes = settings.max_file_size_mb * 1024 * 1024
    if len(data) > max_bytes:
        raise HTTPException(status_code=400, detail="File too large")
    effective = _effective_avatar_content_type(file, safe_name).lower()
    if not effective.startswith("image/"):
        raise HTTPException(status_code=400, detail="Avatar must be image")
    unique_name = f"{uuid.uuid4().hex}_{safe_name}"
    os.makedirs(settings.upload_dir, exist_ok=True)
    out_path = os.path.join(settings.upload_dir, unique_name)
    with open(out_path, "wb") as buffer:
        buffer.write(data)
    current_user.avatar_url = f"/static/uploads/{unique_name}"
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.delete("/me/avatar", response_model=UserPublic)
def delete_avatar(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    avatar_path = current_user.avatar_url or ""
    if avatar_path.startswith("/static/uploads/"):
        filename = os.path.basename(avatar_path)
        file_path = os.path.join(settings.upload_dir, filename)
        if os.path.isfile(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass
    current_user.avatar_url = None
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user

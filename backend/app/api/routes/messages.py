import os
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.db.session import get_db
from app.models import (
    Attachment,
    AttachmentType,
    CallSession,
    CallState,
    ChatMember,
    Message,
    MessageRead,
    NotificationType,
    PinnedMessage,
    User,
)
from app.schemas.message import MessageCreateRequest, MessageForwardRequest, MessageResponse, MessageUpdateRequest
from app.services.chat_service import require_admin_or_owner, require_chat_member
from app.services.deps import get_current_user
from app.services.notification_service import create_notification, push_notification
from app.websocket.manager import manager

router = APIRouter(tags=["messages"])

_EXT_TO_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".svg": "image/svg+xml",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".avi": "video/x-msvideo",
    ".mkv": "video/x-matroska",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".pdf": "application/pdf",
}


def _effective_content_type(file: UploadFile, safe_filename: str) -> str:
    raw = (file.content_type or "").strip()
    rl = raw.lower()
    if raw and rl not in ("application/octet-stream", "application/x-msdownload"):
        return raw
    guessed = _EXT_TO_MIME.get(Path(safe_filename).suffix.lower())
    return guessed or raw or "application/octet-stream"


def _load_message_with_attachments(db: Session, message_id: int) -> Message | None:
    return db.scalar(select(Message).where(Message.id == message_id).options(selectinload(Message.attachments)))


MIME_TO_ATTACHMENT = {
    "image/": AttachmentType.image,
    "video/": AttachmentType.video,
    "audio/": AttachmentType.audio,
    "application/": AttachmentType.document,
    "text/": AttachmentType.file,
}


def _attachment_type(content_type: str) -> AttachmentType:
    cl = (content_type or "").strip().lower()
    for prefix, a_type in MIME_TO_ATTACHMENT.items():
        if cl.startswith(prefix):
            return a_type
    return AttachmentType.file


@router.get("/chats/{chat_id}/messages", response_model=list[MessageResponse])
def list_messages(chat_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_chat_member(db, chat_id, current_user.id)
    messages = db.scalars(
        select(Message)
        .where(Message.chat_id == chat_id)
        .options(selectinload(Message.attachments))
        .order_by(Message.created_at.asc())
    ).all()
    return messages


@router.post("/chats/{chat_id}/messages", response_model=MessageResponse)
async def send_message(
    chat_id: int,
    payload: MessageCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_chat_member(db, chat_id, current_user.id)
    if not payload.content and not payload.reply_to_message_id:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    message = Message(
        chat_id=chat_id,
        author_id=current_user.id,
        content=payload.content,
        reply_to_message_id=payload.reply_to_message_id,
        topic_id=payload.topic_id,
    )
    db.add(message)
    db.commit()
    message = _load_message_with_attachments(db, message.id) or message

    member_ids = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == chat_id)).all()
    for uid in member_ids:
        if uid == current_user.id:
            continue
        n_type = NotificationType.mention if (payload.content and "@" in payload.content) else NotificationType.new_message
        notification = create_notification(db, uid, n_type, "New message", payload.content or "Attachment")
        await push_notification(uid, notification)
    await manager.broadcast_users(
        member_ids,
        "message:new",
        {"chat_id": chat_id, "message_id": message.id, "topic_id": message.topic_id},
    )
    return message


@router.patch("/messages/{message_id}", response_model=MessageResponse)
async def edit_message(
    message_id: int,
    payload: MessageUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    message = db.scalar(select(Message).where(Message.id == message_id))
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    if message.author_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only author can edit message")
    message.content = payload.content
    db.add(message)
    db.commit()
    db.refresh(message)
    member_ids = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == message.chat_id)).all()
    await manager.broadcast_users(member_ids, "message:edited", {"message_id": message.id, "chat_id": message.chat_id})
    out = _load_message_with_attachments(db, message.id)
    return out or message


@router.delete("/messages/{message_id}")
async def delete_message(
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    message = db.scalar(select(Message).where(Message.id == message_id))
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    if message.author_id != current_user.id:
        require_admin_or_owner(db, message.chat_id, current_user.id)
    message.is_deleted = True
    message.content = None
    db.add(message)
    db.commit()
    member_ids = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == message.chat_id)).all()
    await manager.broadcast_users(member_ids, "message:deleted", {"message_id": message.id, "chat_id": message.chat_id})
    return {"ok": True}


@router.get("/chats/{chat_id}/pinned", response_model=MessageResponse | None)
def get_pinned_message(chat_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_chat_member(db, chat_id, current_user.id)
    pin = db.scalar(select(PinnedMessage).where(PinnedMessage.chat_id == chat_id))
    if not pin:
        return None
    message = _load_message_with_attachments(db, pin.message_id)
    return message


@router.post("/messages/{message_id}/pin")
async def pin_message(
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    message = db.scalar(select(Message).where(Message.id == message_id))
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    require_admin_or_owner(db, message.chat_id, current_user.id)
    pin = db.scalar(select(PinnedMessage).where(PinnedMessage.chat_id == message.chat_id))
    if pin:
        pin.message_id = message.id
        pin.pinned_by_user_id = current_user.id
    else:
        pin = PinnedMessage(chat_id=message.chat_id, message_id=message.id, pinned_by_user_id=current_user.id)
    db.add(pin)
    db.commit()
    members = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == message.chat_id)).all()
    await manager.broadcast_users(
        members, "message:pinned", {"chat_id": message.chat_id, "message_id": message.id}
    )
    return {"ok": True}


@router.delete("/chats/{chat_id}/pinned")
async def unpin_message(chat_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_admin_or_owner(db, chat_id, current_user.id)
    pin = db.scalar(select(PinnedMessage).where(PinnedMessage.chat_id == chat_id))
    if pin:
        db.delete(pin)
        db.commit()
    members = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == chat_id)).all()
    await manager.broadcast_users(members, "message:unpinned", {"chat_id": chat_id})
    return {"ok": True}


@router.post("/messages/{message_id}/read")
async def mark_read(
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    message = db.scalar(select(Message).where(Message.id == message_id))
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    require_chat_member(db, message.chat_id, current_user.id)
    mr = db.scalar(select(MessageRead).where(MessageRead.message_id == message_id, MessageRead.user_id == current_user.id))
    if not mr:
        mr = MessageRead(message_id=message_id, user_id=current_user.id)
        db.add(mr)
        db.commit()
    member_ids = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == message.chat_id)).all()
    await manager.broadcast_users(member_ids, "message:read", {"message_id": message_id, "user_id": current_user.id})
    return {"ok": True}


@router.post("/messages/{message_id}/forward", response_model=MessageResponse)
async def forward_message(
    message_id: int,
    payload: MessageForwardRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    source = db.scalar(select(Message).where(Message.id == message_id))
    if not source:
        raise HTTPException(status_code=404, detail="Message not found")
    require_chat_member(db, source.chat_id, current_user.id)
    require_chat_member(db, payload.chat_id, current_user.id)
    msg = Message(
        chat_id=payload.chat_id,
        author_id=current_user.id,
        content=source.content,
        forwarded_from_message_id=source.id,
    )
    db.add(msg)
    db.commit()
    out = _load_message_with_attachments(db, msg.id)
    return out or msg


@router.post("/chats/{chat_id}/attachments", response_model=MessageResponse)
async def upload_attachment(
    chat_id: int,
    file: UploadFile = File(...),
    topic_id: int | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_chat_member(db, chat_id, current_user.id)
    data = await file.read()
    if len(data) > settings.max_file_size_mb * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large")
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "file")
    unique_name = f"{uuid.uuid4().hex}_{safe_name}"
    content_type = _effective_content_type(file, safe_name)
    os.makedirs(settings.upload_dir, exist_ok=True)
    out_path = os.path.join(settings.upload_dir, unique_name)
    with open(out_path, "wb") as f:
        f.write(data)

    message = Message(chat_id=chat_id, author_id=current_user.id, content=None, topic_id=topic_id)
    db.add(message)
    db.commit()
    db.refresh(message)
    att = Attachment(
        message_id=message.id,
        type=_attachment_type(content_type),
        file_name=safe_name,
        file_url=f"/static/uploads/{unique_name}",
        mime_type=content_type,
        size=len(data),
    )
    db.add(att)
    db.commit()
    member_ids = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == chat_id)).all()
    for uid in member_ids:
        if uid == current_user.id:
            continue
        notification = create_notification(
            db,
            uid,
            NotificationType.new_message,
            "New message",
            f"Файл: {safe_name}",
        )
        await push_notification(uid, notification)
    await manager.broadcast_users(
        member_ids,
        "message:new",
        {"chat_id": chat_id, "message_id": message.id, "topic_id": message.topic_id},
    )
    out = _load_message_with_attachments(db, message.id)
    return out or message


@router.post("/calls/start")
async def start_call(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat_id = int(payload.get("chat_id"))
    call_type = payload.get("call_type", "voice")
    callee_id = payload.get("callee_id")
    require_chat_member(db, chat_id, current_user.id)
    call = CallSession(
        chat_id=chat_id,
        caller_id=current_user.id,
        callee_id=callee_id,
        call_type=call_type,
        state=CallState.started,
    )
    db.add(call)
    db.commit()
    db.refresh(call)
    members = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == chat_id)).all()
    await manager.broadcast_users(members, "call:start", {"call_id": call.id, "chat_id": chat_id, "call_type": call_type})
    return call


@router.post("/calls/{call_id}/accept")
async def accept_call(call_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    call = db.scalar(select(CallSession).where(CallSession.id == call_id))
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    require_chat_member(db, call.chat_id, current_user.id)
    call.state = CallState.accepted
    db.add(call)
    db.commit()
    members = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == call.chat_id)).all()
    await manager.broadcast_users(members, "call:accept", {"call_id": call.id, "chat_id": call.chat_id})
    return {"ok": True}


@router.post("/calls/{call_id}/reject")
async def reject_call(call_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    call = db.scalar(select(CallSession).where(CallSession.id == call_id))
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    require_chat_member(db, call.chat_id, current_user.id)
    call.state = CallState.rejected
    db.add(call)
    db.commit()
    members = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == call.chat_id)).all()
    await manager.broadcast_users(members, "call:reject", {"call_id": call.id, "chat_id": call.chat_id})
    return {"ok": True}


@router.post("/calls/{call_id}/end")
async def end_call(call_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    call = db.scalar(select(CallSession).where(CallSession.id == call_id))
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    require_chat_member(db, call.chat_id, current_user.id)
    call.state = CallState.ended
    db.add(call)
    db.commit()
    members = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == call.chat_id)).all()
    await manager.broadcast_users(members, "call:end", {"call_id": call.id, "chat_id": call.chat_id})
    return {"ok": True}

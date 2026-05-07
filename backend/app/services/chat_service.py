from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Chat, ChatMember, MemberRole


def get_chat_or_404(db: Session, chat_id: int) -> Chat:
    chat = db.scalar(select(Chat).where(Chat.id == chat_id))
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    return chat


def get_membership(db: Session, chat_id: int, user_id: int) -> ChatMember | None:
    return db.scalar(select(ChatMember).where(ChatMember.chat_id == chat_id, ChatMember.user_id == user_id))


def require_chat_member(db: Session, chat_id: int, user_id: int) -> ChatMember:
    membership = get_membership(db, chat_id, user_id)
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a chat member")
    return membership


def require_admin_or_owner(db: Session, chat_id: int, user_id: int) -> ChatMember:
    membership = require_chat_member(db, chat_id, user_id)
    if membership.role not in {MemberRole.owner, MemberRole.admin}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin or owner required")
    return membership

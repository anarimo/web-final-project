import os
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.db.session import get_db
from app.models import (
    Chat,
    ChatMember,
    ChatType,
    GroupPrivacy,
    GroupProfile,
    MemberRole,
    NotificationType,
    Topic,
    User,
)
from app.schemas.chat import (
    ChatCreateGroup,
    ChatCreatePrivate,
    ChatCreateSupergroup,
    ChatUpdate,
    LeaveGroupRequest,
    MemberAddRequest,
    MemberRoleUpdateRequest,
    TopicCreateRequest,
    TopicResponse,
)
from app.services.chat_service import get_chat_or_404, require_admin_or_owner, require_chat_member
from app.services.deps import get_current_user
from app.services.notification_service import create_notification, push_notification

router = APIRouter(prefix="/chats", tags=["chats"])

_CHAT_MEMBER_USER = selectinload(Chat.members).selectinload(ChatMember.user)
_USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{5,32}$")


def _chat_public_peer(chat: Chat, viewer_id: int) -> dict | None:
    if chat.type != ChatType.private:
        return None
    for m in chat.members or []:
        if m.user_id == viewer_id:
            continue
        u = m.user
        if not u:
            continue
        return {
            "id": u.id,
            "username": u.username,
            "display_name": u.display_name,
            "avatar_url": u.avatar_url,
            "bio": u.bio,
            "status_text": u.status_text,
            "online_status": u.online_status.value,
            "last_seen": u.last_seen.isoformat() if u.last_seen else None,
        }
    return None


def serialize_chat(chat: Chat, viewer_id: int) -> dict:
    my_membership = next((m for m in (chat.members or []) if m.user_id == viewer_id), None)
    out = {
        "id": chat.id,
        "type": chat.type.value,
        "title": chat.title,
        "description": chat.description,
        "avatar_url": chat.avatar_url,
        "created_at": chat.created_at,
        "member_count": len(chat.members or []),
        "my_role": my_membership.role.value if my_membership else None,
    }
    if chat.group_profile:
        out["privacy_type"] = chat.group_profile.privacy_type.value
        out["username"] = chat.group_profile.username
    peer = _chat_public_peer(chat, viewer_id)
    if peer is not None:
        out["peer_user"] = peer
    return out


def load_chat_with_members(db: Session, chat_id: int) -> Chat | None:
    return db.scalar(
        select(Chat)
        .where(Chat.id == chat_id)
        .options(
            _CHAT_MEMBER_USER,
            selectinload(Chat.topics),
            selectinload(Chat.group_profile),
            selectinload(Chat.pinned_message),
        )
    )


def _normalize_group_username(raw: str | None) -> str | None:
    if raw is None:
        return None
    value = raw.strip().lstrip("@")
    return value or None


def _validate_group_profile(
    db: Session, chat_id: int | None, privacy_type_raw: str, username_raw: str | None
) -> tuple[GroupPrivacy, str | None]:
    try:
        privacy_type = GroupPrivacy(privacy_type_raw.upper())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid privacy type") from exc
    username = _normalize_group_username(username_raw)
    if privacy_type == GroupPrivacy.public:
        if not username:
            raise HTTPException(status_code=400, detail="Public groups require username")
        if not _USERNAME_RE.match(username):
            raise HTTPException(status_code=400, detail="Username must be 5-32 chars: letters, digits, underscore")
        existing = db.scalar(
            select(GroupProfile).where(
                GroupProfile.username == username,
                GroupProfile.chat_id != (chat_id or -1),
            )
        )
        if existing:
            raise HTTPException(status_code=400, detail="Group username already in use")
    else:
        username = None
    return privacy_type, username


@router.get("")
def list_chats(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    chats = db.scalars(
        select(Chat)
        .join(ChatMember, ChatMember.chat_id == Chat.id)
        .where(ChatMember.user_id == current_user.id)
        .options(_CHAT_MEMBER_USER, selectinload(Chat.topics))
    ).all()
    return [serialize_chat(chat, current_user.id) for chat in chats]


@router.post("/private")
def create_private_chat(
    payload: ChatCreatePrivate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot create private chat with yourself")
    existing = db.scalar(
        select(Chat).where(
            Chat.type == ChatType.private,
            Chat.id.in_(
                select(ChatMember.chat_id)
                .where(ChatMember.user_id.in_([current_user.id, payload.user_id]))
                .group_by(ChatMember.chat_id)
                .having(func.count(ChatMember.user_id) == 2)
            ),
        )
    )
    if existing:
        loaded = load_chat_with_members(db, existing.id)
        if loaded:
            return serialize_chat(loaded, current_user.id)
        return serialize_chat(existing, current_user.id)
    chat = Chat(type=ChatType.private)
    db.add(chat)
    db.commit()
    db.refresh(chat)
    db.add_all(
        [
            ChatMember(chat_id=chat.id, user_id=current_user.id, role=MemberRole.owner),
            ChatMember(chat_id=chat.id, user_id=payload.user_id, role=MemberRole.member),
        ]
    )
    db.commit()
    loaded = load_chat_with_members(db, chat.id)
    return serialize_chat(loaded or chat, current_user.id)


@router.post("/group")
def create_group_chat(
    payload: ChatCreateGroup,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not payload.member_ids:
        raise HTTPException(status_code=400, detail="At least one participant is required")
    privacy_type, username = _validate_group_profile(db, None, payload.privacy_type, payload.username)
    chat = Chat(
        type=ChatType.group,
        title=payload.title.strip(),
        description=payload.description,
        avatar_url=payload.avatar_url,
    )
    db.add(chat)
    db.commit()
    db.refresh(chat)
    valid_user_ids = set(
        db.scalars(select(User.id).where(or_(User.id == current_user.id, User.id.in_(payload.member_ids)))).all()
    )
    member_ids = {current_user.id, *(valid_user_ids - {current_user.id})}
    members = []
    for user_id in member_ids:
        members.append(
            ChatMember(
                chat_id=chat.id,
                user_id=user_id,
                role=MemberRole.owner if user_id == current_user.id else MemberRole.member,
            )
        )
    db.add_all(members)
    db.add(GroupProfile(chat_id=chat.id, privacy_type=privacy_type, username=username))
    db.commit()
    loaded = load_chat_with_members(db, chat.id)
    return serialize_chat(loaded or chat, current_user.id)


@router.post("/supergroup")
def create_supergroup_chat(
    payload: ChatCreateSupergroup,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = Chat(type=ChatType.supergroup, title=payload.title, description=payload.description)
    db.add(chat)
    db.commit()
    db.refresh(chat)
    db.add(ChatMember(chat_id=chat.id, user_id=current_user.id, role=MemberRole.owner))
    db.add_all([Topic(chat_id=chat.id, title=title) for title in payload.topics])
    db.commit()
    return serialize_chat(chat, current_user.id)


@router.get("/{chat_id}")
def get_chat(chat_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_chat_member(db, chat_id, current_user.id)
    loaded = load_chat_with_members(db, chat_id)
    if not loaded:
        raise HTTPException(status_code=404, detail="Chat not found")
    return serialize_chat(loaded, current_user.id)


@router.patch("/{chat_id}")
def update_chat(
    chat_id: int,
    payload: ChatUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_admin_or_owner(db, chat_id, current_user.id)
    chat = get_chat_or_404(db, chat_id)
    if payload.title is not None:
        chat.title = payload.title
    if payload.description is not None:
        chat.description = payload.description
    if payload.avatar_url is not None:
        chat.avatar_url = payload.avatar_url
    if chat.type in {ChatType.group, ChatType.supergroup} and (payload.privacy_type is not None or payload.username is not None):
        profile = chat.group_profile or GroupProfile(chat_id=chat.id)
        target_privacy = payload.privacy_type or profile.privacy_type.value
        privacy_type, username = _validate_group_profile(db, chat.id, target_privacy, payload.username if payload.username is not None else profile.username)
        profile.privacy_type = privacy_type
        profile.username = username
        db.add(profile)
    db.add(chat)
    db.commit()
    db.refresh(chat)
    loaded = load_chat_with_members(db, chat.id)
    return serialize_chat(loaded or chat, current_user.id)


@router.post("/group/avatar")
async def upload_group_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "group-avatar")
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large")
    content_type = (file.content_type or "").lower()
    guessed = Path(safe_name).suffix.lower()
    if not content_type.startswith("image/") and guessed not in {".jpg", ".jpeg", ".png", ".gif", ".webp"}:
        raise HTTPException(status_code=400, detail="Avatar must be an image")
    unique_name = f"{uuid.uuid4().hex}_{safe_name}"
    from app.core.config import settings
    os.makedirs(settings.upload_dir, exist_ok=True)
    with open(os.path.join(settings.upload_dir, unique_name), "wb") as f:
        f.write(data)
    return {"avatar_url": f"/static/uploads/{unique_name}"}


@router.delete("/{chat_id}")
def delete_chat(chat_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    membership = require_chat_member(db, chat_id, current_user.id)
    if membership.role != MemberRole.owner:
        raise HTTPException(status_code=403, detail="Only owner can delete chat")
    chat = get_chat_or_404(db, chat_id)
    db.delete(chat)
    db.commit()
    return {"ok": True}


@router.post("/{chat_id}/members")
async def add_member(
    chat_id: int,
    payload: MemberAddRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_admin_or_owner(db, chat_id, current_user.id)
    existing = db.scalar(
        select(ChatMember).where(ChatMember.chat_id == chat_id, ChatMember.user_id == payload.user_id)
    )
    if existing:
        return existing
    member = ChatMember(chat_id=chat_id, user_id=payload.user_id, role=MemberRole.member)
    db.add(member)
    db.commit()
    db.refresh(member)
    n = create_notification(
        db,
        payload.user_id,
        NotificationType.group_invite,
        "Group invite",
        f"You were added to chat {chat_id}",
    )
    await push_notification(payload.user_id, n)
    return member


@router.delete("/{chat_id}/members/{user_id}")
def remove_member(
    chat_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_admin_or_owner(db, chat_id, current_user.id)
    target = db.scalar(select(ChatMember).where(ChatMember.chat_id == chat_id, ChatMember.user_id == user_id))
    if not target:
        raise HTTPException(status_code=404, detail="Member not found")
    actor = require_chat_member(db, chat_id, current_user.id)
    if target.role == MemberRole.owner:
        raise HTTPException(status_code=400, detail="Owner cannot be removed")
    if actor.role == MemberRole.admin and target.role == MemberRole.admin:
        raise HTTPException(status_code=403, detail="Admin cannot remove another admin")
    db.delete(target)
    db.commit()
    return {"ok": True}


@router.patch("/{chat_id}/members/{user_id}/role")
def update_member_role(
    chat_id: int,
    user_id: int,
    payload: MemberRoleUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    actor = require_chat_member(db, chat_id, current_user.id)
    if actor.role != MemberRole.owner:
        raise HTTPException(status_code=403, detail="Only owner can change roles")
    target = db.scalar(select(ChatMember).where(ChatMember.chat_id == chat_id, ChatMember.user_id == user_id))
    if not target:
        raise HTTPException(status_code=404, detail="Member not found")
    if target.role == MemberRole.owner:
        raise HTTPException(status_code=400, detail="Owner role cannot be changed directly")
    try:
        next_role = MemberRole(payload.role.upper())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid role") from exc
    if next_role == MemberRole.owner:
        raise HTTPException(status_code=400, detail="Use ownership transfer flow")
    target.role = next_role
    db.add(target)
    db.commit()
    db.refresh(target)
    return {"ok": True, "role": target.role.value}


@router.get("/{chat_id}/members")
def list_members(chat_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_chat_member(db, chat_id, current_user.id)
    members = db.scalars(select(ChatMember).where(ChatMember.chat_id == chat_id).options(selectinload(ChatMember.user))).all()
    return [
        {
            "user_id": m.user_id,
            "role": m.role.value,
            "joined_at": m.joined_at,
            "user": {
                "id": m.user.id,
                "username": m.user.username,
                "email": m.user.email,
                "display_name": m.user.display_name,
                "avatar_url": m.user.avatar_url,
            },
        }
        for m in members
        if m.user is not None
    ]


@router.post("/{chat_id}/leave")
def leave_group(
    chat_id: int,
    payload: LeaveGroupRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    membership = require_chat_member(db, chat_id, current_user.id)
    if membership.role != MemberRole.owner:
        db.delete(membership)
        db.commit()
        return {"ok": True, "left": True}
    if payload.delete_if_owner:
        chat = get_chat_or_404(db, chat_id)
        db.delete(chat)
        db.commit()
        return {"ok": True, "deleted": True}
    if not payload.new_owner_id:
        raise HTTPException(status_code=400, detail="Owner must transfer ownership or delete group")
    new_owner = db.scalar(
        select(ChatMember).where(ChatMember.chat_id == chat_id, ChatMember.user_id == payload.new_owner_id)
    )
    if not new_owner:
        raise HTTPException(status_code=404, detail="New owner must be an existing member")
    new_owner.role = MemberRole.owner
    membership.role = MemberRole.member
    db.add_all([new_owner, membership])
    db.commit()
    db.delete(membership)
    db.commit()
    return {"ok": True, "left": True, "owner_transferred_to": payload.new_owner_id}


@router.post("/{chat_id}/topics", response_model=TopicResponse)
def create_topic(
    chat_id: int,
    payload: TopicCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_admin_or_owner(db, chat_id, current_user.id)
    chat = get_chat_or_404(db, chat_id)
    if chat.type != ChatType.supergroup:
        raise HTTPException(status_code=400, detail="Topics are only supported in supergroups")
    topic = Topic(chat_id=chat_id, title=payload.title)
    db.add(topic)
    db.commit()
    db.refresh(topic)
    return topic


@router.get("/{chat_id}/topics", response_model=list[TopicResponse])
def list_topics(chat_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_chat_member(db, chat_id, current_user.id)
    chat = get_chat_or_404(db, chat_id)
    if chat.type != ChatType.supergroup:
        raise HTTPException(status_code=400, detail="Topics are only supported in supergroups")
    return db.scalars(select(Topic).where(Topic.chat_id == chat_id)).all()

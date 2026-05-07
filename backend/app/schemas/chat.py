from datetime import datetime

from pydantic import BaseModel, field_validator


class ChatCreatePrivate(BaseModel):
    user_id: int


class ChatCreateGroup(BaseModel):
    title: str
    description: str | None = None
    member_ids: list[int] = []
    avatar_url: str | None = None
    privacy_type: str = "PRIVATE"
    username: str | None = None

    @field_validator("title")
    @classmethod
    def _title_required(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Group title is required")
        return value.strip()


class ChatCreateSupergroup(BaseModel):
    title: str
    description: str | None = None
    topics: list[str] = []


class ChatUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    avatar_url: str | None = None
    privacy_type: str | None = None
    username: str | None = None


class MemberAddRequest(BaseModel):
    user_id: int


class MemberRoleUpdateRequest(BaseModel):
    role: str


class LeaveGroupRequest(BaseModel):
    new_owner_id: int | None = None
    delete_if_owner: bool = False


class TopicCreateRequest(BaseModel):
    title: str


class TopicResponse(BaseModel):
    id: int
    chat_id: int
    title: str
    created_at: datetime

    class Config:
        from_attributes = True

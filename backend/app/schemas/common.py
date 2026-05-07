from datetime import datetime

from pydantic import BaseModel, EmailStr


class UserPublic(BaseModel):
    id: int
    username: str
    email: EmailStr
    display_name: str
    avatar_url: str | None = None
    bio: str | None = None
    status_text: str | None = None
    online_status: str
    last_seen: datetime | None = None
    created_at: datetime

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class MessageText(BaseModel):
    message: str

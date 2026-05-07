from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator


class MessageCreateRequest(BaseModel):
    content: str | None = None
    reply_to_message_id: int | None = None
    topic_id: int | None = None


class MessageUpdateRequest(BaseModel):
    content: str


class MessageForwardRequest(BaseModel):
    chat_id: int


class AttachmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    file_name: str
    file_url: str
    mime_type: str
    size: int
    created_at: datetime

    @field_validator("type", mode="before")
    @classmethod
    def _attachment_type(cls, value: object) -> str:
        return value.value if hasattr(value, "value") else str(value)


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    chat_id: int
    author_id: int
    content: str | None = None
    reply_to_message_id: int | None = None
    forwarded_from_message_id: int | None = None
    topic_id: int | None = None
    is_deleted: bool
    created_at: datetime
    updated_at: datetime
    attachments: list[AttachmentResponse] = []

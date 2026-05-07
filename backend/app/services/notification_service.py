from sqlalchemy.orm import Session

from app.models import Notification, NotificationType
from app.websocket.manager import manager


def create_notification(
    db: Session,
    user_id: int,
    n_type: NotificationType,
    title: str,
    content: str,
) -> Notification:
    notification = Notification(
        user_id=user_id,
        type=n_type,
        title=title,
        content=content,
    )
    db.add(notification)
    db.commit()
    db.refresh(notification)
    return notification


async def push_notification(user_id: int, notification: Notification):
    await manager.send_to_user(
        user_id,
        "notification:new",
        {
            "id": notification.id,
            "type": notification.type.value,
            "title": notification.title,
            "content": notification.content,
            "is_read": notification.is_read,
        },
    )

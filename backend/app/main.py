from datetime import datetime, timezone

from fastapi import Depends, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.routes.router import api_router
from app.core.config import settings
from app.db.session import Base, engine, get_db
from app.models import ChatMember, OnlineStatus, User
from app.websocket.manager import manager

app = FastAPI(title=settings.app_name)

_cors_origins = [
    origin.strip()
    for origin in settings.frontend_url.split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.api_v1_prefix)
app.mount("/static", StaticFiles(directory="app/static"), name="static")


@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)


@app.get("/health")
def health():
    return {"ok": True}


def _ws_user(token: str, db: Session) -> User | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        sub = payload.get("sub")
        if not sub:
            return None
        return db.scalar(select(User).where(User.id == int(sub)))
    except JWTError:
        return None


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, db: Session = Depends(get_db)):
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=1008)
        return
    user = _ws_user(token, db)
    if not user:
        await websocket.close(code=1008)
        return
    await manager.connect(user.id, websocket)
    user.online_status = OnlineStatus.online
    user.last_seen = datetime.now(timezone.utc)
    db.add(user)
    db.commit()

    member_chat_ids = db.scalars(select(ChatMember.chat_id).where(ChatMember.user_id == user.id)).all()
    member_user_ids = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id.in_(member_chat_ids))).all()
    await manager.broadcast_users(list(set(member_user_ids)), "user:online", {"user_id": user.id})

    try:
        while True:
            data = await websocket.receive_json()
            event = data.get("event")
            payload = data.get("data", {})
            if event == "user:typing":
                chat_id = payload.get("chat_id")
                if chat_id:
                    member_ids = db.scalars(select(ChatMember.user_id).where(ChatMember.chat_id == int(chat_id))).all()
                    await manager.broadcast_users(
                        member_ids, "user:typing", {"chat_id": int(chat_id), "user_id": user.id}
                    )
    except WebSocketDisconnect:
        manager.disconnect(user.id, websocket)
        user.online_status = OnlineStatus.offline
        user.last_seen = datetime.now(timezone.utc)
        db.add(user)
        db.commit()
        await manager.broadcast_users(list(set(member_user_ids)), "user:offline", {"user_id": user.id})

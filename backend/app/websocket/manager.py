from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self):
        self.user_connections: dict[int, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: int, websocket: WebSocket):
        await websocket.accept()
        self.user_connections[user_id].add(websocket)

    def disconnect(self, user_id: int, websocket: WebSocket):
        if user_id in self.user_connections:
            self.user_connections[user_id].discard(websocket)
            if not self.user_connections[user_id]:
                del self.user_connections[user_id]

    async def send_to_user(self, user_id: int, event: str, payload: dict[str, Any]):
        for ws in list(self.user_connections.get(user_id, set())):
            await ws.send_json({"event": event, "data": payload})

    async def broadcast_users(self, user_ids: list[int], event: str, payload: dict[str, Any]):
        for user_id in user_ids:
            await self.send_to_user(user_id, event, payload)


manager = ConnectionManager()

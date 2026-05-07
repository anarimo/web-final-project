<<<<<<< HEAD
# Realtime Messenger (Final Project)

A full-stack Telegram/Discord-inspired messenger built with:
- Frontend: Next.js + TypeScript + Tailwind
- Backend: FastAPI + SQLAlchemy + WebSocket
- Database: SQLite (dev) or PostgreSQL (docker)
- Auth: JWT + bcrypt password hashing
- Uploads: local file storage under `backend/app/static/uploads`

## Features implemented

- Authentication: register, login, JWT-protected endpoints, logout (client token removal), current user endpoint
- User profile: avatar upload, display name, username, bio, status text, online/offline presence + last seen
- Chats: private, groups, supergroups with topics, group edit/delete, add/remove members, owner/admin roles
- Realtime messaging: instant message delivery, typing indicator, read event, edit/delete message, reply field support
- Attachments: image/video/audio/document uploads and rendering with preview/download
- Notifications: new message, group invite, mention notifications; unread/read states
- Calls: realistic call session lifecycle endpoints/events (`call:start`, `call:accept`, `call:end`)
- Responsive UI: sidebar chats, main chat window, notifications panel, profile settings page

## Project structure

```txt
backend/    FastAPI API + WebSocket + SQLAlchemy
frontend/   Next.js client app
```

## Quick start

### 1) Start PostgreSQL

```bash
docker compose up -d
```

### 2) Backend setup

```bash
cd backend
python -m venv venv
.\venv\Scripts\activate   # Windows
# source venv/bin/activate  # macOS/Linux
pip install -r requirements.txt
cp .env.example .env
python -m uvicorn app.main:app --reload --port 8000
```

Backend runs on `http://localhost:8000` (REST under `/api/v1`, WebSocket at `/ws`).

### 3) Frontend setup

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Point `NEXT_PUBLIC_API_ORIGIN` / `NEXT_PUBLIC_SOCKET_URL` at the same host as uvicorn (default `http://localhost:8000`).

Frontend runs on `http://localhost:3000`.

## API overview

Все маршруты ниже с префиксом **`/api/v1`**.

### Auth
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`

### Users
- `GET /api/v1/users/me`
- `PATCH /api/v1/users/me`
- `POST /api/v1/users/me/avatar`
- `GET /api/v1/users?q=...`

### Chats
- `GET /api/v1/chats`
- `POST /api/v1/chats/private`
- `POST /api/v1/chats/group`
- `POST /api/v1/chats/supergroup`
- `PATCH /api/v1/chats/:id`
- `DELETE /api/v1/chats/:id`
- `POST /api/v1/chats/:id/members`
- `DELETE /api/v1/chats/:id/members/:userId`

### Messages and attachments
- `GET /api/v1/chats/:id/messages`
- `POST /api/v1/chats/:id/messages`
- `PATCH /api/v1/messages/:id`
- `DELETE /api/v1/messages/:id`
- `POST /api/v1/chats/:id/attachments`

### Notifications
- `GET /api/v1/notifications`
- `PATCH /api/v1/notifications/:id/read`

### Calls
- `POST /api/v1/calls/start`
- `POST /api/v1/calls/:id/accept`
- `POST /api/v1/calls/:id/end`

## WebSocket events

- `message:new`
- `message:edited`
- `message:deleted`
- `message:read`
- `user:typing`
- `user:online`
- `user:offline`
- `notification:new`
- `call:start`
- `call:accept`
- `call:end`

## Notes

- File uploads are served from `backend/app/static/uploads` (URL prefix `/static/uploads/...`).
- For production, move uploads to object storage (S3/GCS) and use signed URLs.
- This codebase is intentionally modular and ready for extracting routes/services into separate modules as it scales.
=======
# web-final-project
>>>>>>> 5332c70ec8897115148d43fb12064de2dc967c9d

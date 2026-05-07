# FastAPI Messenger Backend

## Stack
- Python + FastAPI
- PostgreSQL + SQLAlchemy
- Alembic migrations
- JWT authentication
- WebSocket real-time events
- Local attachments in `app/static/uploads`

## Project structure
- `app/main.py`
- `app/core/config.py`
- `app/core/security.py`
- `app/db/session.py`
- `app/models/`
- `app/schemas/`
- `app/api/routes/`
- `app/services/`
- `app/websocket/`
- `alembic/`

## Setup
1. Create venv and activate it.
2. Install dependencies:
   - `pip install -r requirements.txt`
3. Copy env:
   - `cp .env.example .env`
4. Run migrations:
   - `alembic upgrade head`
5. Run server:
   - `uvicorn app.main:app --reload`

## Environment variables
- `DATABASE_URL`
- `JWT_SECRET`
- `JWT_ALGORITHM`
- `ACCESS_TOKEN_EXPIRE_MINUTES`
- `UPLOAD_DIR`
- `MAX_FILE_SIZE_MB`

## WebSocket testing
- Connect to: `ws://localhost:8000/ws?token=JWT_TOKEN`
- Send events:
  - `{"event":"user:typing","data":{"chat_id":1}}`

Server pushes events:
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
- `call:reject`
- `call:end`

## Demo users
Register using:
- `POST /api/v1/auth/register`

or through Swagger at `/docs`.

## Tests
- `pytest`

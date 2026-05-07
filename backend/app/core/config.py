from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Messenger Backend"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./messenger.db"
    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7
    upload_dir: str = "app/static/uploads"
    max_file_size_mb: int = 20
    # Documented для Docker/Makefile; конкретный порт задаёт флаг `--port` у uvicorn
    port: int = 8000
    # Разрешённый Origin для браузера; несколько значений через запятую
    frontend_url: str = "http://localhost:3000"


settings = Settings()

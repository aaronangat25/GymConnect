from functools import lru_cache
from typing import Literal, Self

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEV_JWT_SECRET = "dev-only-jwt-secret-change-me-in-production-32chars"
_DEV_QR_HMAC_SECRET = "dev-only-qr-hmac-secret-change-me-in-prod-32chars"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "GymConnect API — IronPulse Fitness"
    api_v1_prefix: str = "/api/v1"
    environment: Literal["development", "test", "production"] = "development"

    database_url: str = (
        "postgresql+asyncpg://gymconnect:gymconnect@localhost:5432/gymconnect"
    )

    jwt_secret: str = _DEV_JWT_SECRET
    qr_hmac_secret: str = _DEV_QR_HMAC_SECRET
    payment_webhook_secret: str = ""
    jwt_algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7

    cors_origins: list[str] = ["http://localhost:5173"]
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_secure: bool = False

    demo_mode: bool = False

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    smtp_host: str = "localhost"
    smtp_port: int = 1025
    resend_api_key: str = ""

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def validate_production_secrets(self) -> Self:
        if self.environment == "production":
            if (
                not self.jwt_secret
                or self.jwt_secret == _DEV_JWT_SECRET
                or len(self.jwt_secret) < 32
            ):
                raise ValueError(
                    "JWT_SECRET must be set to a strong secret (>= 32 chars) in production."
                )
            if (
                not self.qr_hmac_secret
                or self.qr_hmac_secret == _DEV_QR_HMAC_SECRET
                or len(self.qr_hmac_secret) < 32
            ):
                raise ValueError(
                    "QR_HMAC_SECRET must be set to a strong secret (>= 32 chars) in production."
                )
            if self.payment_webhook_secret and len(self.payment_webhook_secret) < 32:
                raise ValueError(
                    "PAYMENT_WEBHOOK_SECRET must be at least 32 characters when configured."
                )
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production.")
            if any(origin.strip() == "*" for origin in self.cors_origins):
                raise ValueError("CORS_ORIGINS cannot contain '*' in production.")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()

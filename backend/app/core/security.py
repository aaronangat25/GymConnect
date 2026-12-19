import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import get_settings

_password_hasher = PasswordHasher()


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_access_token(
    *,
    user_id: UUID,
    role: str,
    branch_id: UUID | None = None,
) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "role": role,
        "branch_id": str(branch_id) if branch_id else None,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.access_token_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def sign_qr_payload(payload: str) -> str:
    settings = get_settings()
    digest = hmac.new(
        settings.qr_hmac_secret.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload}.{digest[:24]}"


def verify_qr_signature(signed_token: str) -> str | None:
    if "." not in signed_token:
        return None
    payload, provided_sig = signed_token.rsplit(".", 1)
    expected = sign_qr_payload(payload).rsplit(".", 1)[1]
    if hmac.compare_digest(provided_sig, expected):
        return payload
    return None


def _get_payment_webhook_key() -> bytes:
    """Return a dedicated HMAC key for payment checkout tokens."""
    settings = get_settings()
    if settings.payment_webhook_secret:
        return settings.payment_webhook_secret.encode("utf-8")
    return hmac.new(
        settings.jwt_secret.encode("utf-8"),
        b"payment_webhook",
        hashlib.sha256,
    ).digest()


def sign_payment_webhook(
    payment_id: UUID,
    user_id: UUID | None,
    amount_php: Decimal,
) -> str:
    """Compute an HMAC-SHA256 hex signature bound to payment, user, and amount."""
    normalized_amount = f"{Decimal(amount_php).quantize(Decimal('0.01'))}"
    payload = f"payment:{payment_id}:{user_id or 'anon'}:{normalized_amount}"
    return hmac.new(
        _get_payment_webhook_key(),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def verify_payment_webhook_signature(
    payment_id: UUID,
    user_id: UUID | None,
    amount_php: Decimal,
    signature: str,
) -> bool:
    """Verify the HMAC-SHA256 signature on a simulated payment webhook."""
    expected = sign_payment_webhook(payment_id, user_id, amount_php)
    return hmac.compare_digest(signature, expected)

"""Encrypts secrets KIKI keeps for businesses (app signing keys and their passwords) with APP_SECRETS_KEY.
Losing that key means the keys can't be read again, and Google won't accept app updates signed with a new key:
keep a safe copy of it outside this computer."""

from cryptography.fernet import Fernet

from app.config import get_settings


class SecretsNotConfigured(RuntimeError):
    pass


def _box() -> Fernet:
    key = get_settings().app_secrets_key
    if not key:
        raise SecretsNotConfigured("APP_SECRETS_KEY isn't set")
    return Fernet(key.encode())


def seal(data: bytes) -> str:
    return _box().encrypt(data).decode()


def unseal(token: str) -> bytes:
    return _box().decrypt(token.encode())

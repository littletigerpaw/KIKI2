"""The business's App Store Connect API key (Apple's official way for tools to work in an Apple account).
KIKI uses it to register the app's ID in the business's account and, from the builder, to sign and upload the
iPhone app. The key itself is stored encrypted (app/secrets_box.py) and never shown again."""

import json
import time
import urllib.error
import urllib.request

import jwt
from cryptography.hazmat.primitives.asymmetric.ec import EllipticCurvePrivateKey
from cryptography.hazmat.primitives.serialization import load_pem_private_key

API = "https://api.appstoreconnect.apple.com/v1"


class AppleError(Exception):
    pass


def check_key(p8: str) -> None:
    """The .p8 file Apple gives you: an EC private key."""
    try:
        key = load_pem_private_key(p8.encode(), password=None)
    except (ValueError, TypeError):
        raise AppleError("That isn't the .p8 key file from App Store Connect") from None
    if not isinstance(key, EllipticCurvePrivateKey):
        raise AppleError("That isn't the .p8 key file from App Store Connect")


def token(issuer_id: str, key_id: str, p8: str) -> str:
    now = int(time.time())
    return jwt.encode({"iss": issuer_id, "iat": now, "exp": now + 15 * 60, "aud": "appstoreconnect-v1"}, p8, algorithm="ES256",
                      headers={"kid": key_id, "typ": "JWT"})


def register_bundle_id(issuer_id: str, key_id: str, p8: str, bundle_id: str, name: str) -> str:
    """Registers the app's ID in the business's Apple account (fine if it's already there). Returns a message."""
    body = {"data": {"type": "bundleIds", "attributes": {"identifier": bundle_id, "name": name[:60] or bundle_id, "platform": "IOS"}}}
    req = urllib.request.Request(f"{API}/bundleIds", data=json.dumps(body).encode(), method="POST",
                                 headers={"Authorization": f"Bearer {token(issuer_id, key_id, p8)}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20):
            return "registered"
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:500]
        if e.code == 409 or "DUPLICATE" in detail.upper() or "already" in detail.lower():
            return "already registered"
        if e.code in (401, 403):
            raise AppleError("Apple didn't accept that key. Check the Issuer ID and Key ID, and that the key has the App Manager role") from None
        raise AppleError(f"Apple said: {detail or e.reason}") from None
    except urllib.error.URLError:
        raise AppleError("Couldn't reach Apple just now. Try again in a minute") from None

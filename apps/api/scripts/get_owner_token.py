"""Obtain a fresh LOCAL owner JWT for live verification scripts.

Root cause this replaces:
  - Magic-link / OTP verify often returns otp_expired on local GoTrue.
  - Stale ``.tmp_import_token`` may hold a Cloud JWT (wrong issuer) while
    the API uses loopback Supabase → session 401.

Strategy (deterministic, LOCAL-only):
  1. Refuse non-loopback SUPABASE_URL.
  2. Resolve owner email (env VERIFY_OWNER_EMAIL, else first Auth user with
     an active owner membership; default shimdurac@gmail.com / aegisspectra…).
  3. Admin-set a known local password (does not delete the user).
  4. Password-grant a fresh access_token.
  5. Write token to scripts/.tmp_import_token and print TOKEN_OK.

Does not connect to Cloud. Does not delete users or workspaces.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import urlparse

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[3]
load_dotenv(ROOT / ".env")
load_dotenv(ROOT / "apps" / "api" / ".env")

# Local-only password for harness password-grant (not a production secret).
LOCAL_HARNESS_PASSWORD = os.environ.get("VERIFY_OWNER_PASSWORD", "LocalVerify-Owner-2026!")

PREFERRED_EMAILS = [
    os.environ.get("VERIFY_OWNER_EMAIL", "").strip(),
    "shimdurac@gmail.com",
    "aegisspectra@gmail.com",
]


def _die(msg: str, code: int = 1) -> None:
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def _assert_loopback(url: str) -> None:
    host = (urlparse(url).hostname or "").lower()
    if host not in {"127.0.0.1", "localhost"}:
        _die(f"Refusing non-local SUPABASE_URL host={host!r} — LOCAL verification only")


def _svc_headers(service: str) -> dict[str, str]:
    return {
        "apikey": service,
        "Authorization": f"Bearer {service}",
        "Content-Type": "application/json",
    }


def _get_user(client: httpx.Client, url: str, headers: dict[str, str], user_id: str) -> dict | None:
    res = client.get(f"{url}/auth/v1/admin/users/{user_id}", headers=headers)
    if res.status_code != 200:
        return None
    data = res.json() or {}
    return data.get("user") if isinstance(data.get("user"), dict) else data


def _find_user_by_email(client: httpx.Client, url: str, headers: dict[str, str], email: str) -> dict | None:
    # Paginate modestly — large per_page can flake on local GoTrue.
    page = 1
    target = email.lower()
    while page <= 20:
        res = client.get(
            f"{url}/auth/v1/admin/users",
            headers=headers,
            params={"page": page, "per_page": 50},
        )
        if res.status_code != 200:
            _die(f"admin/users failed {res.status_code}: {res.text[:300]}")
        batch = (res.json() or {}).get("users") or []
        if not batch:
            return None
        for u in batch:
            if str(u.get("email") or "").lower() == target:
                return u
        if len(batch) < 50:
            return None
        page += 1
    return None


def _owner_memberships_for_user(
    client: httpx.Client, url: str, headers: dict[str, str], user_id: str
) -> list[dict]:
    res = client.get(
        f"{url}/rest/v1/workspace_memberships",
        headers={**headers, "Prefer": "return=representation"},
        params={
            "user_id": f"eq.{user_id}",
            "role_key": "eq.owner",
            "status": "eq.active",
            "select": "user_id,workspace_id,role_key,status",
            "limit": "10",
        },
    )
    if res.status_code != 200:
        return []
    data = res.json()
    return data if isinstance(data, list) else []


def _list_owner_memberships(client: httpx.Client, url: str, headers: dict[str, str]) -> list[dict]:
    res = client.get(
        f"{url}/rest/v1/workspace_memberships",
        headers={**headers, "Prefer": "return=representation"},
        params={
            "role_key": "eq.owner",
            "status": "eq.active",
            "select": "user_id,workspace_id,role_key,status",
            "order": "created_at.desc",
            "limit": "200",
        },
    )
    if res.status_code != 200:
        _die(f"workspace_memberships lookup failed {res.status_code}: {res.text[:300]}")
    data = res.json()
    return data if isinstance(data, list) else []


def _resolve_owner(client: httpx.Client, url: str, headers: dict[str, str]) -> tuple[str, str, str]:
    """Return (email, user_id, workspace_id)."""
    # 1) Preferred emails — membership lookup scoped by user_id (avoids limit truncation).
    for preferred in PREFERRED_EMAILS:
        if not preferred:
            continue
        u = _find_user_by_email(client, url, headers, preferred)
        if not u:
            continue
        uid = str(u["id"])
        memberships = _owner_memberships_for_user(client, url, headers, uid)
        if memberships:
            return preferred.lower(), uid, str(memberships[0]["workspace_id"])

    # 2) Any recent active owner membership
    for m in _list_owner_memberships(client, url, headers):
        uid = str(m.get("user_id") or "")
        ws = str(m.get("workspace_id") or "")
        if not uid or not ws:
            continue
        u = _get_user(client, url, headers, uid)
        email = str((u or {}).get("email") or "")
        if email:
            return email.lower(), uid, ws

    _die(
        "No local Auth user with an active owner membership found. "
        "Register/onboard a workspace locally first, or set VERIFY_OWNER_EMAIL."
    )
    raise AssertionError("unreachable")


def _set_password(client: httpx.Client, url: str, headers: dict[str, str], user_id: str, password: str) -> None:
    res = client.put(
        f"{url}/auth/v1/admin/users/{user_id}",
        headers=headers,
        json={"password": password, "email_confirm": True},
    )
    if res.status_code not in {200, 201}:
        _die(f"admin set password failed {res.status_code}: {res.text[:400]}")


def _password_grant(client: httpx.Client, url: str, anon: str, email: str, password: str) -> str:
    res = client.post(
        f"{url}/auth/v1/token?grant_type=password",
        headers={
            "apikey": anon,
            "Authorization": f"Bearer {anon}",
            "Content-Type": "application/json",
        },
        json={"email": email, "password": password},
    )
    if res.status_code != 200:
        _die(f"password grant failed {res.status_code}: {res.text[:400]}")
    access = (res.json() or {}).get("access_token")
    if not access:
        _die("password grant returned no access_token")
    return str(access)


def _assert_local_token(access: str) -> dict:
    """Decode JWT payload (no verify) and require local/demo issuer traits."""
    import base64
    import json as _json

    parts = access.split(".")
    if len(parts) < 2:
        _die("access_token is not a JWT")
    payload = parts[1]
    pad = "=" * (-len(payload) % 4)
    raw = base64.urlsafe_b64decode(payload + pad)
    data = _json.loads(raw.decode("utf-8"))
    iss = str(data.get("iss") or "")
    if "supabase.co" in iss and "127.0.0.1" not in iss and "localhost" not in iss:
        _die(f"Refusing Cloud-issued JWT iss={iss!r}")
    return data


def main() -> int:
    url = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    anon = os.environ.get("SUPABASE_ANON_KEY") or ""
    service = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    if not url or not anon or not service:
        _die("SUPABASE_URL / ANON / SERVICE_ROLE_KEY missing in .env")
    _assert_loopback(url)

    headers = _svc_headers(service)
    with httpx.Client(timeout=45.0) as client:
        email, user_id, workspace_id = _resolve_owner(client, url, headers)
        print("owner_email", email)
        print("owner_user_id", user_id)
        print("owner_workspace_id", workspace_id)
        _set_password(client, url, headers, user_id, LOCAL_HARNESS_PASSWORD)
        print("password_set", True)
        access = _password_grant(client, url, anon, email, LOCAL_HARNESS_PASSWORD)
        claims = _assert_local_token(access)
        print("token_sub", claims.get("sub"))
        print("token_email", claims.get("email"))
        print("token_iss", claims.get("iss"))
        if str(claims.get("sub")) != user_id:
            _die(f"token sub mismatch: {claims.get('sub')} != {user_id}")

    out = Path(__file__).resolve().parent / ".tmp_import_token"
    out.write_text(access, encoding="utf-8")
    print("TOKEN_OK", out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

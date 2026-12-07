"""Best-effort geocode for site addresses (Nominatim / OpenStreetMap)."""

from __future__ import annotations

import logging
from typing import Any

import httpx

from .errors import ApiError

logger = logging.getLogger("site-secure")

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "SiteSecureLocal/1.0 (field arrival; contact: local-dev)"


def address_query(address: dict[str, Any] | None) -> str:
    if not address or not isinstance(address, dict):
        return ""
    street = " ".join(
        part
        for part in (str(address.get("street") or "").strip(), str(address.get("house_number") or "").strip())
        if part
    )
    city = str(address.get("city") or "").strip()
    line = str(address.get("line") or address.get("formatted") or "").strip()
    parts = [p for p in (street or line, city, "ישראל") if p]
    return ", ".join(parts)


def geocode_address(address: dict[str, Any] | None) -> tuple[float, float]:
    query = address_query(address)
    if not query:
        raise ApiError(409, "RESOURCE_STATE", "לאתר אין כתובת שאפשר לתרגם למיקום.")
    try:
        res = httpx.get(
            NOMINATIM_URL,
            params={"q": query, "format": "json", "limit": 1},
            headers={"User-Agent": USER_AGENT, "Accept-Language": "he"},
            timeout=8.0,
        )
    except Exception as exc:
        logger.warning("site_geocode_transport_failed query=%s err=%s", query, exc)
        raise ApiError(503, "API_UNAVAILABLE", "לא ניתן לתרגם את כתובת האתר למיקום כרגע.") from None
    if res.status_code != 200:
        logger.warning("site_geocode_bad_status status=%s body=%s", res.status_code, res.text[:200])
        raise ApiError(503, "API_UNAVAILABLE", "לא ניתן לתרגם את כתובת האתר למיקום כרגע.")
    rows = res.json() if res.content else []
    if not isinstance(rows, list) or not rows:
        raise ApiError(409, "RESOURCE_STATE", "לא נמצא מיקום לכתובת האתר.")
    try:
        lat = float(rows[0]["lat"])
        lng = float(rows[0]["lon"])
    except (KeyError, TypeError, ValueError) as exc:
        raise ApiError(503, "API_UNAVAILABLE", "לא ניתן לתרגם את כתובת האתר למיקום כרגע.") from exc
    return lat, lng

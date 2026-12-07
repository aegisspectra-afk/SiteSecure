"""DEMO-5: complete installation job — checklist gates, assets, warranty, billing, handover."""

from __future__ import annotations

import time
from datetime import UTC, date, datetime, timedelta
from typing import Any

from .errors import ApiError
from .installed_assets_from_planned import (
    allocate_asset_code,
    build_create_plan,
    count_assets_by_planned_item,
    display_name_for_asset,
)
from .notify import emit_notification, in_app_allowed
from .quote_tokens import hash_public_token, new_public_token
from .rest import as_list, created_or_403
from .supabase_service import ServiceClient

HANDOVER_MIN_MONTHS = 12
HANDOVER_EXTRA_DAYS = 30


def _today() -> date:
    return datetime.now(UTC).date()


def _warranty_months(ws: dict[str, Any]) -> int | None:
    field_ops = ws.get("field_ops") if isinstance(ws.get("field_ops"), dict) else {}
    raw = field_ops.get("warranty_months")
    try:
        n = int(raw)
    except (TypeError, ValueError):
        return None
    return n if n > 0 else None


def handover_expires_at(*, warranty_ends: date | None, completed_on: date) -> datetime:
    """End of warranty + 30 days, minimum 12 months from completion."""
    min_end = completed_on + timedelta(days=HANDOVER_MIN_MONTHS * 30)
    if warranty_ends is not None:
        candidate = warranty_ends + timedelta(days=HANDOVER_EXTRA_DAYS)
        end = max(candidate, min_end)
    else:
        end = min_end
    return datetime(end.year, end.month, end.day, 23, 59, 59, tzinfo=UTC)


def _delivery_satisfies_signature_gate(delivery: dict[str, Any] | None) -> bool:
    """Dual-signing: delivery pad / physical print path can replace job-level customer signature."""
    if not isinstance(delivery, dict):
        return False
    mode = str(delivery.get("signing_mode") or "digital").strip()
    method = str(delivery.get("method") or "").strip()
    if mode == "physical":
        return True
    if method in {"refused_accept", "not_completed"}:
        return True
    refusal = delivery.get("refusal") if isinstance(delivery.get("refusal"), dict) else {}
    if method == "received_refused_sign" or (
        isinstance(delivery.get("recipient_signature"), dict)
        and delivery["recipient_signature"].get("refused")
    ):
        return bool(refusal.get("received_anyway") or delivery.get("received_anyway"))
    rsig = delivery.get("recipient_signature") if isinstance(delivery.get("recipient_signature"), dict) else {}
    return bool(str(rsig.get("image_data_url") or "").strip())


def validate_completion_gates(
    svc: ServiceClient,
    workspace_id: str,
    job: dict[str, Any],
    *,
    delivery: dict[str, Any] | None = None,
) -> list[str]:
    """Return Hebrew blockers; empty means ok to complete."""
    job_id = str(job["id"])
    blockers: list[str] = []
    items = as_list(
        svc.get(
            "job_checklist_items",
            params={
                "job_id": f"eq.{job_id}",
                "workspace_id": f"eq.{workspace_id}",
                "select": "id,label_he,required,completed,not_applicable,photo_required,photo_document_id",
                "limit": "500",
            },
        )
    )
    for item in items:
        label = str(item.get("label_he") or "סעיף")
        done = bool(item.get("completed")) or bool(item.get("not_applicable"))
        if item.get("required") and not done:
            blockers.append(label)
            continue
        if item.get("photo_required") and done and not item.get("not_applicable"):
            doc_id = item.get("photo_document_id")
            if not doc_id:
                blockers.append(f"{label} — חסרה תמונה")
                continue
            docs = as_list(
                svc.get(
                    "documents",
                    params={
                        "id": f"eq.{doc_id}",
                        "workspace_id": f"eq.{workspace_id}",
                        "select": "id",
                        "limit": "1",
                    },
                )
            )
            if not docs:
                blockers.append(f"{label} — התמונה לא נמצאה")

    sig_id = job.get("customer_signature_document_id")
    delivery_ok = _delivery_satisfies_signature_gate(delivery)
    if delivery_ok:
        pass
    elif not sig_id:
        blockers.append("חתימת לקוח")
    else:
        docs = as_list(
            svc.get(
                "documents",
                params={
                    "id": f"eq.{sig_id}",
                    "workspace_id": f"eq.{workspace_id}",
                    "entity_type": "eq.job",
                    "entity_id": f"eq.{job_id}",
                    "kind": "eq.signature",
                    "select": "id",
                    "limit": "1",
                },
            )
        )
        if not docs:
            blockers.append("חתימת לקוח — המסמך אינו תקין")
    return blockers


def _roles_with_jobs_assign(svc: ServiceClient) -> set[str]:
    rows = as_list(
        svc.get(
            "role_permissions",
            params={"permission_key": "eq.jobs.assign", "select": "role_key", "limit": "100"},
        )
    )
    return {str(r.get("role_key")) for r in rows if r.get("role_key")}


def users_with_jobs_manage(svc: ServiceClient, workspace_id: str) -> list[str]:
    """Active members whose role grants jobs.assign (job management)."""
    assign_roles = _roles_with_jobs_assign(svc) | {"owner"}
    members = as_list(
        svc.get(
            "workspace_memberships",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "status": "eq.active",
                "select": "user_id,role_key,workspace_role_key",
                "limit": "500",
            },
        )
    )
    out: list[str] = []
    for m in members:
        role = str(m.get("workspace_role_key") or m.get("role_key") or "")
        if role == "founding_technician":
            role = "technician"
        if role == "owner" or role in assign_roles:
            uid = str(m.get("user_id") or "")
            if uid:
                out.append(uid)
    return list(dict.fromkeys(out))


def workspace_missing_warranty_months(svc: ServiceClient, workspace_id: str) -> bool:
    rows = as_list(
        svc.get(
            "workspaces",
            params={"id": f"eq.{workspace_id}", "select": "id,field_ops", "limit": "1"},
        )
    )
    if not rows:
        return True
    return _warranty_months(rows[0]) is None


def _install_equipment(
    svc: ServiceClient,
    *,
    workspace_id: str,
    project_id: str,
    site_id: str,
    customer_id: str | None,
    source_quote_id: str | None = None,
) -> list[str]:
    from .cctv_camera_placements import expand_location_notes, load_placements_for_quote

    planned = as_list(
        svc.get(
            "project_planned_items",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "project_id": f"eq.{project_id}",
                "select": "*",
                "limit": "2000",
            },
        )
    )
    planned = [p for p in planned if not p.get("is_optional")]
    counts = count_assets_by_planned_item(svc, workspace_id, project_id)
    plan = build_create_plan(planned, counts)
    placements: list[dict] = []
    if source_quote_id:
        try:
            placements = load_placements_for_quote(svc, workspace_id, source_quote_id)
        except Exception:
            placements = []
    camera_slots = sum(
        int(entry.get("remaining") or 0)
        for entry in plan
        if str(entry.get("category") or "") == "camera" and int(entry.get("remaining") or 0) > 0
    )
    location_queue = expand_location_notes(placements, camera_slots) if placements and camera_slots else []
    loc_idx = 0
    created_ids: list[str] = []
    reserved: set[str] = set()
    today = _today().isoformat()
    for entry in plan:
        remaining = int(entry.get("remaining") or 0)
        if remaining <= 0:
            continue
        item = entry["planned_item"]
        category = str(entry["category"])
        total = int(entry.get("qty") or remaining)
        existing = int(entry.get("existing") or 0)
        for i in range(remaining):
            code = allocate_asset_code(
                svc,
                workspace_id=workspace_id,
                site_id=site_id,
                category=category,
                reserved=reserved,
            )
            reserved.add(code)
            payload = {
                "workspace_id": workspace_id,
                "site_id": site_id,
                "project_id": project_id,
                "project_planned_item_id": entry["planned_item_id"],
                "category": category,
                "status": "installed",
                "name": display_name_for_asset(item, index=existing + i + 1, total=total),
                "asset_code": code,
                "manufacturer": item.get("manufacturer"),
                "model": item.get("model"),
                "installed_at": today,
            }
            if category == "camera" and loc_idx < len(location_queue):
                payload["location_note"] = location_queue[loc_idx]
                loc_idx += 1
            row = created_or_403(svc.post("equipment", payload))
            created_ids.append(str(row["id"]))
    return created_ids


def _update_project_status(svc: ServiceClient, workspace_id: str, project_id: str) -> str | None:
    proj_rows = as_list(
        svc.get(
            "projects",
            params={
                "id": f"eq.{project_id}",
                "workspace_id": f"eq.{workspace_id}",
                "select": "id,status",
                "limit": "1",
            },
        )
    )
    if not proj_rows:
        return None
    jobs = as_list(
        svc.get(
            "jobs",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "project_id": f"eq.{project_id}",
                "select": "id,status",
                "limit": "500",
            },
        )
    )
    statuses = [str(j.get("status") or "") for j in jobs]
    if not statuses:
        return None
    all_done = all(s in {"completed", "cancelled"} for s in statuses)
    any_completed = any(s == "completed" for s in statuses)
    current = str(proj_rows[0].get("status") or "")
    target = None
    if all_done and any_completed:
        target = "completed"
    elif current == "planned":
        target = "in_progress"
    if target and target != current:
        svc.patch(
            "projects",
            {"status": target},
            params={"id": f"eq.{project_id}", "workspace_id": f"eq.{workspace_id}"},
        )
    return target


def _create_warranty(
    svc: ServiceClient,
    *,
    workspace_id: str,
    job: dict[str, Any],
    months: int | None,
    actor: str,
) -> dict[str, Any]:
    job_id = str(job["id"])
    existing = as_list(
        svc.get(
            "warranties",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "job_id": f"eq.{job_id}",
                "select": "id,number,status,starts_on,ends_on,job_id",
                "limit": "1",
            },
        )
    )
    if existing:
        return existing[0]

    starts = _today()
    if months:
        # approximate month add
        year = starts.year + (starts.month - 1 + months) // 12
        month = (starts.month - 1 + months) % 12 + 1
        day = min(starts.day, 28)
        ends = date(year, month, day)
        status = "active"
        title = "אחריות התקנה"
    else:
        ends = None
        status = "draft"
        title = "ממתין להגדרת תקופה"

    payload: dict[str, Any] = {
        "workspace_id": workspace_id,
        "type": "installation",
        "status": status,
        "customer_id": job["customer_id"],
        "site_id": job["site_id"],
        "starts_on": starts.isoformat(),
        "ends_on": ends.isoformat() if ends else None,
        "job_id": job_id,
        "title": title,
        "policy": {"source": "installation_complete", "warranty_months": months},
    }
    row = created_or_403(svc.post("warranties", payload))
    return row


def _maybe_billing_item(
    svc: ServiceClient,
    *,
    workspace_id: str,
    job: dict[str, Any],
    project_completed: bool,
) -> str | None:
    project_id = job.get("project_id")
    quote_id = None
    amount = None
    currency = "ILS"

    if project_id:
        proj = as_list(
            svc.get(
                "projects",
                params={
                    "id": f"eq.{project_id}",
                    "workspace_id": f"eq.{workspace_id}",
                    "select": "id,source_quote_id",
                    "limit": "1",
                },
            )
        )
        if proj and proj[0].get("source_quote_id"):
            quote_id = proj[0]["source_quote_id"]
        # One item per project when last job closes
        if not project_completed:
            return None
        existing = as_list(
            svc.get(
                "billing_pending_items",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "project_id": f"eq.{project_id}",
                    "status": "eq.pending",
                    "select": "id",
                    "limit": "1",
                },
            )
        )
        if existing:
            return str(existing[0]["id"])
    else:
        existing = as_list(
            svc.get(
                "billing_pending_items",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "job_id": f"eq.{job['id']}",
                    "select": "id",
                    "limit": "1",
                },
            )
        )
        if existing:
            return str(existing[0]["id"])

    if quote_id:
        q = as_list(
            svc.get(
                "quotes",
                params={
                    "id": f"eq.{quote_id}",
                    "workspace_id": f"eq.{workspace_id}",
                    "select": "id,total_gross,currency",
                    "limit": "1",
                },
            )
        )
        if q:
            amount = q[0].get("total_gross")
            currency = str(q[0].get("currency") or "ILS")

    payload = {
        "workspace_id": workspace_id,
        "job_id": None if project_id else job["id"],
        "project_id": project_id,
        "quote_id": quote_id,
        "amount_gross": amount,
        "currency": currency,
        "status": "pending",
    }
    row = created_or_403(svc.post("billing_pending_items", payload))
    return str(row["id"])


def mint_handover_link(
    svc: ServiceClient,
    *,
    workspace_id: str,
    job_id: str,
    actor: str | None,
    warranty: dict[str, Any] | None,
) -> tuple[str, str, datetime]:
    """Revoke prior links and mint a new token. Returns (token, access_id, expires_at)."""
    now = datetime.now(UTC).isoformat()
    svc.patch(
        "handover_public_access",
        {"revoked_at": now},
        params={
            "workspace_id": f"eq.{workspace_id}",
            "job_id": f"eq.{job_id}",
            "revoked_at": "is.null",
        },
    )
    completed_on = _today()
    ends = None
    if warranty and warranty.get("ends_on"):
        try:
            ends = date.fromisoformat(str(warranty["ends_on"])[:10])
        except ValueError:
            ends = None
    expires = handover_expires_at(warranty_ends=ends, completed_on=completed_on)
    token = new_public_token()
    row = created_or_403(
        svc.post(
            "handover_public_access",
            {
                "workspace_id": workspace_id,
                "job_id": job_id,
                "token_hash": hash_public_token(token),
                "expires_at": expires.isoformat(),
                "created_by": actor,
            },
        )
    )
    return token, str(row["id"]), expires


def _load_job_row(svc: ServiceClient, workspace_id: str, job_id: str) -> dict[str, Any] | None:
    rows = as_list(
        svc.get(
            "jobs",
            params={"id": f"eq.{job_id}", "workspace_id": f"eq.{workspace_id}", "select": "*", "limit": "1"},
        )
    )
    return rows[0] if rows else None


def _completion_notes_match(job: dict[str, Any], result: dict[str, Any], notes: str | None) -> bool:
    """True when a replay uses the same body that created the completion."""
    req = result.get("request") if isinstance(result.get("request"), dict) else None
    if isinstance(req, dict) and "completion_notes" in req:
        return req.get("completion_notes") == notes
    return job.get("completion_notes") == notes


def _idempotency_conflict() -> ApiError:
    return ApiError(409, "IDEMPOTENCY_CONFLICT", "מפתח הבקשה כבר שימש עם תוכן אחר")


def _replay_if_ready(
    svc: ServiceClient,
    workspace_id: str,
    job_id: str,
    idempotency_key: str,
    *,
    completion_notes: str | None = None,
    waits: int = 20,
) -> dict[str, Any] | None:
    """Return a replay payload when another worker finished the same idempotency key."""
    for _ in range(max(waits, 1)):
        row = _load_job_row(svc, workspace_id, job_id)
        if not row:
            return None
        if row.get("status") == "completed" and row.get("completion_idempotency_key") == idempotency_key:
            result = row.get("completion_result") if isinstance(row.get("completion_result"), dict) else {}
            if not _completion_notes_match(row, result, completion_notes):
                raise _idempotency_conflict()
            if result.get("handover_url") or result.get("warranty_id") is not None:
                return {"job": row, "replay": True, **result}
        elif row.get("status") == "completed":
            raise ApiError(409, "JOB_ALREADY_COMPLETED", "העבודה כבר הושלמה")
        time.sleep(0.05)
    row = _load_job_row(svc, workspace_id, job_id) or {}
    if row.get("status") == "completed" and row.get("completion_idempotency_key") == idempotency_key:
        result = row.get("completion_result") if isinstance(row.get("completion_result"), dict) else {}
        if not _completion_notes_match(row, result, completion_notes):
            raise _idempotency_conflict()
        return {"job": row, "replay": True, **result}
    return None


def _rollback_partial_completion(
    svc: ServiceClient,
    *,
    workspace_id: str,
    job_id: str,
    previous_status: str,
    equipment_ids: list[str],
) -> None:
    """Undo side effects when the completion chain fails after claiming the job."""
    svc.delete(
        "outbound_messages",
        params={"workspace_id": f"eq.{workspace_id}", "job_id": f"eq.{job_id}"},
    )
    svc.delete(
        "notifications",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "entity_type": "eq.job",
            "entity_id": f"eq.{job_id}",
            "type": "eq.job.completed",
        },
    )
    svc.patch(
        "handover_public_access",
        {"revoked_at": datetime.now(UTC).isoformat()},
        params={
            "workspace_id": f"eq.{workspace_id}",
            "job_id": f"eq.{job_id}",
            "revoked_at": "is.null",
        },
    )
    svc.delete(
        "billing_pending_items",
        params={"workspace_id": f"eq.{workspace_id}", "job_id": f"eq.{job_id}"},
    )
    svc.delete(
        "warranties",
        params={"workspace_id": f"eq.{workspace_id}", "job_id": f"eq.{job_id}"},
    )
    for eid in equipment_ids:
        svc.delete(
            "equipment",
            params={"workspace_id": f"eq.{workspace_id}", "id": f"eq.{eid}"},
        )
    svc.patch(
        "jobs",
        {
            "status": previous_status or "in_progress",
            "completed_at": None,
            "completed_by": None,
            "completion_idempotency_key": None,
            "completion_result": None,
            "completion_notes": None,
        },
        params={"id": f"eq.{job_id}", "workspace_id": f"eq.{workspace_id}"},
    )


def complete_installation(
    svc: ServiceClient,
    *,
    workspace_id: str,
    job: dict[str, Any],
    actor: str,
    completion_notes: str | None,
    idempotency_key: str,
    web_public_url: str,
    delivery: dict[str, Any] | None = None,
    actor_name: str | None = None,
    actor_role: str | None = None,
) -> dict[str, Any]:
    """Run the DEMO-5 completion chain. Caller already authorized jobs.complete."""
    job_id = str(job["id"])
    previous_status = str(job.get("status") or "in_progress")

    # Idempotent replay — same key + same body only; different body is a conflict.
    if job.get("status") == "completed" and job.get("completion_idempotency_key") == idempotency_key:
        result = job.get("completion_result") if isinstance(job.get("completion_result"), dict) else {}
        if not _completion_notes_match(job, result, completion_notes):
            raise _idempotency_conflict()
        if result.get("handover_url") or result.get("warranty_id") is not None:
            return {"job": job, "replay": True, **result}
        replay = _replay_if_ready(
            svc, workspace_id, job_id, idempotency_key, completion_notes=completion_notes
        )
        if replay:
            return replay

    if job.get("status") == "completed":
        raise ApiError(409, "JOB_ALREADY_COMPLETED", "העבודה כבר הושלמה")

    blockers = validate_completion_gates(svc, workspace_id, job, delivery=delivery)
    if blockers:
        raise ApiError(
            409,
            "COMPLETION_BLOCKED",
            "לא ניתן לסיים — חסרים פריטים",
            details={"missing": blockers},
        )

    ws_rows = as_list(
        svc.get("workspaces", params={"id": f"eq.{workspace_id}", "select": "id,field_ops,name", "limit": "1"})
    )
    ws = ws_rows[0] if ws_rows else {}
    months = _warranty_months(ws)

    now = datetime.now(UTC).isoformat()
    patch = {
        "status": "completed",
        "completed_at": now,
        "completed_by": actor,
        "completion_idempotency_key": idempotency_key,
    }
    if completion_notes is not None:
        patch["completion_notes"] = completion_notes

    # Claim the job only while still in_progress — parallel callers lose and replay.
    patched = as_list(
        svc.patch(
            "jobs",
            patch,
            params={
                "id": f"eq.{job_id}",
                "workspace_id": f"eq.{workspace_id}",
                "status": "eq.in_progress",
                "select": "*",
            },
            prefer="return=representation",
        )
    )
    if not patched:
        replay = _replay_if_ready(
            svc, workspace_id, job_id, idempotency_key, completion_notes=completion_notes
        )
        if replay:
            return replay
        raise ApiError(409, "RESOURCE_STATE", "לא ניתן לעדכן את העבודה")
    job_row = patched[0]

    equipment_ids: list[str] = []
    project_status = None
    warranty: dict[str, Any] = {}
    billing_id = None
    token = ""
    handover_url = ""
    notification_ids: list[str] = []
    outbound: dict[str, Any] = {}

    try:
        project_id = job.get("project_id")
        if project_id and job.get("site_id"):
            source_quote_id = None
            proj_rows = as_list(
                svc.get(
                    "projects",
                    params={
                        "id": f"eq.{project_id}",
                        "workspace_id": f"eq.{workspace_id}",
                        "select": "source_quote_id",
                        "limit": "1",
                    },
                )
            )
            if proj_rows and proj_rows[0].get("source_quote_id"):
                source_quote_id = str(proj_rows[0]["source_quote_id"])
            equipment_ids = _install_equipment(
                svc,
                workspace_id=workspace_id,
                project_id=str(project_id),
                site_id=str(job["site_id"]),
                customer_id=str(job["customer_id"]) if job.get("customer_id") else None,
                source_quote_id=source_quote_id,
            )
            project_status = _update_project_status(svc, workspace_id, str(project_id))

        warranty = _create_warranty(svc, workspace_id=workspace_id, job=job_row, months=months, actor=actor)

        if project_id:
            if project_status == "completed":
                billing_id = _maybe_billing_item(
                    svc, workspace_id=workspace_id, job=job_row, project_completed=True
                )
        else:
            billing_id = _maybe_billing_item(
                svc, workspace_id=workspace_id, job=job_row, project_completed=True
            )

        token, _access_id, _expires = mint_handover_link(
            svc,
            workspace_id=workspace_id,
            job_id=job_id,
            actor=actor,
            warranty=warranty,
        )
        base = web_public_url.rstrip("/")
        handover_url = f"{base}/h/{token}"

        recipients = users_with_jobs_manage(svc, workspace_id)
        title = "עבודה הושלמה"
        body = f"העבודה {job_row.get('number') or ''} הושלמה"
        if months is None:
            body += " · האחריות ממתינה להגדרת תקופה"
        for uid in recipients:
            if uid == actor:
                continue
            if not in_app_allowed(svc, workspace_id, uid, "job.completed"):
                continue
            try:
                rows = as_list(
                    svc.post(
                        "notifications",
                        {
                            "workspace_id": workspace_id,
                            "recipient_user_id": uid,
                            "type": "job.completed",
                            "title": title,
                            "body": body,
                            "entity_type": "job",
                            "entity_id": job_id,
                            "payload": {
                                "job_id": job_id,
                                "warranty_pending_period": months is None,
                                "handover_url": handover_url,
                            },
                        },
                    )
                )
                if rows:
                    notification_ids.append(str(rows[0].get("id") or ""))
            except Exception:
                existing = as_list(
                    svc.get(
                        "notifications",
                        params={
                            "workspace_id": f"eq.{workspace_id}",
                            "recipient_user_id": f"eq.{uid}",
                            "type": "eq.job.completed",
                            "entity_id": f"eq.{job_id}",
                            "select": "id",
                            "limit": "1",
                        },
                    )
                )
                if existing:
                    notification_ids.append(str(existing[0]["id"]))

        if months is None:
            for uid in recipients:
                if uid == actor:
                    continue
                emit_notification(
                    svc,
                    workspace_id=workspace_id,
                    recipient_user_id=uid,
                    event_type="job.completed",
                    title="אחריות ממתינה להגדרת תקופה",
                    body=(
                        f"לעבודה {job_row.get('number') or ''} נוצרה אחריות ללא תקופה — "
                        "יש להגדיר חודשי אחריות בסביבה"
                    ),
                    entity_type="warranty",
                    entity_id=str(warranty.get("id") or ""),
                    actor_user_id=actor,
                )

        customer_email = None
        cname = ""
        if job.get("customer_id"):
            cust = as_list(
                svc.get(
                    "customers",
                    params={
                        "id": f"eq.{job['customer_id']}",
                        "workspace_id": f"eq.{workspace_id}",
                        "select": "email,display_name",
                        "limit": "1",
                    },
                )
            )
            if cust:
                customer_email = cust[0].get("email")
                cname = cust[0].get("display_name") or ""

        try:
            outbound = created_or_403(
                svc.post(
                    "outbound_messages",
                    {
                        "workspace_id": workspace_id,
                        "job_id": job_id,
                        "channel": "email",
                        "status": "preview",
                        "recipient": customer_email,
                        "subject": "תעודת מסירה",
                        "body": (
                            f"שלום{(' ' + cname) if cname else ''},\n"
                            f"ההתקנה הושלמה. תעודת המסירה:\n{handover_url}"
                        ),
                    },
                )
            )
        except ApiError:
            existing_out = as_list(
                svc.get(
                    "outbound_messages",
                    params={
                        "workspace_id": f"eq.{workspace_id}",
                        "job_id": f"eq.{job_id}",
                        "select": "id",
                        "limit": "1",
                    },
                )
            )
            outbound = existing_out[0] if existing_out else {}

        delivery_block = None
        if delivery is not None:
            from .handover_delivery import normalize_delivery_payload

            site_address_fallback = None
            if job.get("site_id"):
                site_rows = as_list(
                    svc.get(
                        "sites",
                        params={
                            "id": f"eq.{job['site_id']}",
                            "workspace_id": f"eq.{workspace_id}",
                            "select": "address",
                            "limit": "1",
                        },
                    )
                )
                if site_rows:
                    addr = site_rows[0].get("address")
                    if isinstance(addr, dict):
                        site_address_fallback = ", ".join(
                            str(p).strip()
                            for p in (
                                addr.get("line") or addr.get("street") or addr.get("formatted"),
                                addr.get("city"),
                            )
                            if p
                        )
                    elif isinstance(addr, str):
                        site_address_fallback = addr.strip()
            delivery_block = normalize_delivery_payload(
                delivery,
                actor_id=actor,
                actor_name=actor_name,
                actor_role=actor_role,
                company_name=(ws.get("name") if isinstance(ws, dict) else None),
                site_address_fallback=site_address_fallback,
            )

        result = {
            "warranty_id": str(warranty.get("id") or ""),
            "equipment_ids": equipment_ids,
            "billing_item_id": billing_id,
            "notification_ids": [n for n in notification_ids if n],
            "outbound_message_id": str(outbound.get("id") or ""),
            "handover_url": handover_url,
            "handover_token": token,
            "project_status": project_status,
            "warranty_pending_period": months is None,
            "request": {"completion_notes": completion_notes},
        }
        if delivery_block is not None:
            result["delivery"] = delivery_block
        # Freeze legal declarations for this certificate (later template edits must not rewrite it).
        from .handover_legal import snapshot_legal_template

        settings_for_legal = as_list(
            svc.get(
                "workspace_settings",
                params={"workspace_id": f"eq.{workspace_id}", "select": "branding", "limit": "1"},
            )
        )
        result["legal_snapshot"] = snapshot_legal_template(
            settings_row=settings_for_legal[0] if settings_for_legal else None
        )
        svc.patch(
            "jobs",
            {"completion_result": {k: v for k, v in result.items() if k != "handover_token"}},
            params={"id": f"eq.{job_id}", "workspace_id": f"eq.{workspace_id}"},
        )
        refreshed = _load_job_row(svc, workspace_id, job_id)
        return {"job": refreshed if refreshed else job_row, "replay": False, **result}
    except Exception:
        _rollback_partial_completion(
            svc,
            workspace_id=workspace_id,
            job_id=job_id,
            previous_status=previous_status,
            equipment_ids=equipment_ids,
        )
        raise


def assemble_handover_document(svc: ServiceClient, access: dict) -> dict[str, Any]:
    """Public certificate payload for /h/{token} and PDF."""
    workspace_id = str(access["workspace_id"])
    job_id = str(access["job_id"])
    jobs = as_list(
        svc.get(
            "jobs",
            params={
                "id": f"eq.{job_id}",
                "workspace_id": f"eq.{workspace_id}",
                "select": "*",
                "limit": "1",
            },
        )
    )
    if not jobs or jobs[0].get("status") != "completed":
        raise ApiError(404, "NOT_FOUND", "לא נמצא")
    job = jobs[0]

    ws = as_list(
        svc.get(
            "workspaces",
            params={"id": f"eq.{workspace_id}", "select": "id,name,field_ops", "limit": "1"},
        )
    )
    settings_rows = as_list(
        svc.get(
            "workspace_settings",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "select": "branding",
                "limit": "1",
            },
        )
    )
    settings_row = settings_rows[0] if settings_rows else {}
    branding = (settings_row.get("branding") if isinstance(settings_row, dict) else None) or {}
    if not isinstance(branding, dict):
        branding = {}
    # Legal overlay lives under branding.handover.legal (no migration).
    if isinstance(settings_row, dict):
        settings_row = {**settings_row, "branding": branding}

    # Free plan: handover certificate always SITE SECURE branded (no installer brand).
    from .authz.capabilities import plan_capability_enabled

    plan_key = "free"
    sub_rows = as_list(
        svc.get(
            "subscriptions",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "select": "plan_key",
                "limit": "1",
            },
        )
    )
    if sub_rows:
        plan_key = str(sub_rows[0].get("plan_key") or "free")
    free_branding = not plan_capability_enabled(plan_key, "branding.custom_handover")
    if free_branding:
        branding = {
            "display_name": "SITE SECURE",
            "brand_name": "SITE SECURE",
            "logo_url": None,
            "brand_primary": None,
            "primary_color": None,
            "phone": None,
        }

    customer = {}
    if job.get("customer_id"):
        rows = as_list(
            svc.get(
                "customers",
                params={
                    "id": f"eq.{job['customer_id']}",
                    "workspace_id": f"eq.{workspace_id}",
                    "select": "display_name,phone,email",
                    "limit": "1",
                },
            )
        )
        customer = rows[0] if rows else {}

    site = {}
    if job.get("site_id"):
        rows = as_list(
            svc.get(
                "sites",
                params={
                    "id": f"eq.{job['site_id']}",
                    "workspace_id": f"eq.{workspace_id}",
                    "select": "name,address",
                    "limit": "1",
                },
            )
        )
        site = rows[0] if rows else {}

    from .documents.formatters import format_date_he, format_datetime_he_il

    # Technician + team: assignees first, then completed_by profile (never invent names).
    assignees = as_list(
        svc.get(
            "assignments",
            params={
                "resource_type": "eq.job",
                "resource_id": f"eq.{job_id}",
                "workspace_id": f"eq.{workspace_id}",
                "unassigned_at": "is.null",
                "select": "user_id,created_at",
                "order": "created_at.asc",
                "limit": "20",
            },
        )
    )
    profile_ids = [str(a["user_id"]) for a in assignees if a.get("user_id")]
    completed_by = str(job.get("completed_by") or "").strip()
    if completed_by and completed_by not in profile_ids:
        profile_ids.append(completed_by)
    names_by_id: dict[str, str] = {}
    if profile_ids:
        profiles = as_list(
            svc.get(
                "profiles",
                params={
                    "id": f"in.({','.join(profile_ids)})",
                    "select": "id,full_name",
                },
            )
        )
        for p in profiles:
            label = (p.get("full_name") or "").strip()
            if label:
                names_by_id[str(p["id"])] = label
    team_names = [names_by_id[str(a["user_id"])] for a in assignees if names_by_id.get(str(a.get("user_id")))]
    tech_name = team_names[0] if team_names else names_by_id.get(completed_by)

    equipment_select = (
        "name,manufacturer,model,serial,asset_code,category,location_note,status"
    )
    equipment: list[dict[str, Any]] = []
    if job.get("project_id"):
        equipment = as_list(
            svc.get(
                "equipment",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "project_id": f"eq.{job['project_id']}",
                    "select": equipment_select,
                    "order": "created_at.asc",
                    "limit": "200",
                },
            )
        )
    # Field jobs list by site; fall back so site-linked assets still appear on the certificate.
    if not equipment and job.get("site_id"):
        equipment = as_list(
            svc.get(
                "equipment",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "site_id": f"eq.{job['site_id']}",
                    "select": equipment_select,
                    "order": "created_at.asc",
                    "limit": "200",
                },
            )
        )

    warranties = as_list(
        svc.get(
            "warranties",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "job_id": f"eq.{job_id}",
                "select": "id,number,status,starts_on,ends_on,title,type,policy",
                "limit": "1",
            },
        )
    )
    warranty = warranties[0] if warranties else None
    warranty_label = None
    warranty_public: dict[str, Any] | None = None
    if warranty:
        starts_disp = format_date_he(warranty.get("starts_on")) or None
        ends_disp = format_date_he(warranty.get("ends_on")) or None
        if warranty.get("status") == "draft" or not (warranty.get("starts_on") and warranty.get("ends_on")):
            warranty_label = "ממתין להגדרת תקופה"
            warranty_public = {
                "number": warranty.get("number"),
                "status": warranty.get("status") or "draft",
                "pending_period": True,
            }
        else:
            warranty_label = (
                f"{warranty.get('number') or ''} · {starts_disp or ''}–{ends_disp or ''}"
            ).strip(" ·")
            warranty_public = {
                "number": warranty.get("number"),
                "status": warranty.get("status"),
                "starts_on": warranty.get("starts_on"),
                "ends_on": warranty.get("ends_on"),
                "starts_on_display": starts_disp,
                "ends_on_display": ends_disp,
                "title": warranty.get("title"),
                "type": warranty.get("type"),
                "pending_period": False,
            }

    checklist = as_list(
        svc.get(
            "job_checklist_items",
            params={
                "job_id": f"eq.{job_id}",
                "workspace_id": f"eq.{workspace_id}",
                "select": "label_he,completed,not_applicable,required",
                "order": "sort_order.asc",
                "limit": "200",
            },
        )
    )
    done = sum(1 for c in checklist if c.get("completed"))
    na = sum(1 for c in checklist if c.get("not_applicable"))
    total = len(checklist)

    site_address = ""
    raw_addr = site.get("address")
    if isinstance(raw_addr, dict):
        addr_parts = [
            raw_addr.get("line") or raw_addr.get("street") or raw_addr.get("formatted"),
            raw_addr.get("city"),
        ]
        site_address = ", ".join(str(p).strip() for p in addr_parts if p)
    elif isinstance(raw_addr, str):
        site_address = raw_addr.strip()

    project_name = None
    project_number = None
    if job.get("project_id"):
        projects = as_list(
            svc.get(
                "projects",
                params={
                    "id": f"eq.{job['project_id']}",
                    "workspace_id": f"eq.{workspace_id}",
                    "select": "id,name,number",
                    "limit": "1",
                },
            )
        )
        if projects:
            project_name = (projects[0].get("name") or "").strip() or None
            project_number = (projects[0].get("number") or "").strip() or None

    from .documents.company_profile import company_block_from_profile, normalize_company_profile
    from .handover_legal import public_legal_projection, snapshot_legal_template

    workspace_row = ws[0] if ws else {"name": None}
    if free_branding:
        company = {
            "brand_name": "SITE SECURE",
            "display_name": "SITE SECURE",
            "name": "SITE SECURE",
            "legal_name": "SITE SECURE",
            "logo_url": None,
            "brand_primary": None,
            "phone": None,
            "platform_branded": True,
        }
    else:
        profile = normalize_company_profile(workspace_row, branding)
        company = company_block_from_profile(profile)
        company["platform_branded"] = False
        # Ensure brand_name for PDF header
        company.setdefault(
            "brand_name",
            company.get("display_name") or company.get("name") or workspace_row.get("name"),
        )

    completed_raw = job.get("completed_at")
    started_raw = job.get("started_at")
    signed_raw = job.get("customer_signed_at")
    doc_status = "signed" if signed_raw else "issued"
    customer_notes = (job.get("completion_notes") or "").strip() or None

    cr = job.get("completion_result") if isinstance(job.get("completion_result"), dict) else {}
    # Immutable: prefer frozen snapshot from completion_result so later template edits never rewrite old certs.
    legal_snap = cr.get("legal_snapshot") if isinstance(cr.get("legal_snapshot"), dict) else None
    if not legal_snap:
        legal_snap = snapshot_legal_template(settings_row=settings_row if isinstance(settings_row, dict) else None)
        # Persist once so subsequent template changes cannot rewrite issued certificates.
        try:
            new_cr = {**cr, "legal_snapshot": legal_snap}
            svc.patch(
                "jobs",
                {"completion_result": new_cr},
                params={"id": f"eq.{job_id}", "workspace_id": f"eq.{workspace_id}"},
            )
        except Exception:
            pass

    return {
        "number": job.get("number"),
        "title": job.get("title"),
        "kind": job.get("kind"),
        "status": doc_status,
        "status_label": "נחתם על ידי הלקוח" if doc_status == "signed" else "הונפק",
        "page_count_hint": 2,
        "company": company,
        "customer": {
            "display_name": customer.get("display_name"),
            "phone": customer.get("phone"),
            "email": customer.get("email"),
        },
        "site": {"name": site.get("name"), "address": site_address},
        "project": (
            {
                "id": job.get("project_id"),
                "name": project_name,
                "number": project_number,
            }
            if (project_name or project_number or job.get("project_id"))
            else None
        ),
        "ids": {
            "workspace_id": workspace_id,
            "job_id": job_id,
            "customer_id": job.get("customer_id"),
            "site_id": job.get("site_id"),
            "project_id": job.get("project_id"),
        },
        "technician_name": tech_name,
        "team": team_names,
        "started_at": started_raw,
        "started_at_display": format_datetime_he_il(started_raw) or None,
        "completed_at": completed_raw,
        "completed_at_display": format_datetime_he_il(completed_raw) or None,
        "issued_at_display": format_datetime_he_il(completed_raw) or None,
        "warranty_label": warranty_label,
        "warranty": warranty_public,
        "equipment": [
            {
                "name": e.get("name"),
                "category": e.get("category"),
                "manufacturer": e.get("manufacturer"),
                "model": e.get("model"),
                "serial": e.get("serial"),
                "asset_code": e.get("asset_code"),
                "location_note": e.get("location_note"),
                "qty": 1,
            }
            for e in equipment
            if (e.get("name") or "").strip()
        ],
        "checklist_summary": {"done": done, "not_applicable": na, "total": total},
        "checklist": [
            {
                "label": c.get("label_he"),
                "done": bool(c.get("completed")),
                "not_applicable": bool(c.get("not_applicable")),
                "required": bool(c.get("required")),
                "status": (
                    "done"
                    if c.get("completed")
                    else ("na" if c.get("not_applicable") else "pending")
                ),
            }
            for c in checklist
            if (c.get("label_he") or "").strip()
        ],
        "customer_notes": customer_notes,
        "signer_name": job.get("customer_signer_name"),
        "signed_at": signed_raw,
        "signed_at_display": format_datetime_he_il(signed_raw) or None,
        "technician_signed_name": tech_name,
        "technician_signed_at_display": format_datetime_he_il(completed_raw) or None,
        "delivery": _public_delivery_from_job(job),
        "legal": public_legal_projection(legal_snap),
        "legal_snapshot": legal_snap,
    }


def _public_delivery_from_job(job: dict[str, Any]) -> dict[str, Any] | None:
    from .handover_delivery import public_delivery_projection

    cr = job.get("completion_result") if isinstance(job.get("completion_result"), dict) else {}
    return public_delivery_projection(cr.get("delivery") if isinstance(cr.get("delivery"), dict) else None)


def handover_readiness_issues(svc: ServiceClient, workspace_id: str, job: dict[str, Any]) -> list[dict[str, str]]:
    """Internal gates before treating a handover certificate as final/complete."""
    issues: list[dict[str, str]] = []
    job_id = str(job.get("id") or "")
    if job.get("status") != "completed":
        issues.append({"code": "job_not_completed", "message": "יש להשלים את העבודה לפני הפקת תעודה סופית"})
        return issues

    assignees = as_list(
        svc.get(
            "assignments",
            params={
                "resource_type": "eq.job",
                "resource_id": f"eq.{job_id}",
                "workspace_id": f"eq.{workspace_id}",
                "unassigned_at": "is.null",
                "select": "user_id",
                "limit": "20",
            },
        )
    )
    profile_ids = [str(a["user_id"]) for a in assignees if a.get("user_id")]
    completed_by = str(job.get("completed_by") or "").strip()
    if completed_by:
        profile_ids.append(completed_by)
    tech_ok = False
    if profile_ids:
        profiles = as_list(
            svc.get(
                "profiles",
                params={"id": f"in.({','.join(sorted(set(profile_ids)))})", "select": "id,full_name"},
            )
        )
        tech_ok = any((p.get("full_name") or "").strip() for p in profiles)
    if not tech_ok:
        issues.append({"code": "technician_missing", "message": "חסר שם טכנאי — שייכו טכנאי או עדכנו פרופיל לפני הפקה סופית"})

    warranties = as_list(
        svc.get(
            "warranties",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "job_id": f"eq.{job_id}",
                "select": "id,status,starts_on,ends_on",
                "limit": "1",
            },
        )
    )
    warranty = warranties[0] if warranties else None
    if not warranty or warranty.get("status") == "draft" or not (warranty.get("starts_on") and warranty.get("ends_on")):
        issues.append({"code": "warranty_period_missing", "message": "לא הוגדרה תקופת אחריות — יש להשלים לפני מסמך סופי"})

    equipment: list[dict[str, Any]] = []
    if job.get("project_id"):
        equipment = as_list(
            svc.get(
                "equipment",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "project_id": f"eq.{job['project_id']}",
                    "select": "id",
                    "limit": "1",
                },
            )
        )
    elif job.get("site_id"):
        equipment = as_list(
            svc.get(
                "equipment",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "site_id": f"eq.{job['site_id']}",
                    "select": "id",
                    "limit": "1",
                },
            )
        )
    if not equipment:
        issues.append({"code": "equipment_empty", "message": "לא משויך ציוד להתקנה — בדקו לפני מסירה ללקוח"})

    cr = job.get("completion_result") if isinstance(job.get("completion_result"), dict) else {}
    delivery_snap = cr.get("delivery") if isinstance(cr.get("delivery"), dict) else None
    if not job.get("customer_signature_document_id") and not _delivery_satisfies_signature_gate(delivery_snap):
        issues.append({"code": "customer_signature_missing", "message": "חסרה חתימת לקוח על העבודה"})

    return issues


def resolve_job_handover_link(svc: ServiceClient, workspace_id: str, job: dict[str, Any]) -> dict[str, Any]:
    """Active public link + readiness for office/field UI (no raw token)."""
    job_id = str(job.get("id") or "")
    access_rows = as_list(
        svc.get(
            "handover_public_access",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "job_id": f"eq.{job_id}",
                "revoked_at": "is.null",
                "select": "id,expires_at,created_at,revoked_at",
                "order": "created_at.desc",
                "limit": "1",
            },
        )
    )
    access = access_rows[0] if access_rows else None
    link_active = False
    expires_at = None
    if access:
        expires_at = access.get("expires_at")
        try:
            exp = datetime.fromisoformat(str(expires_at or "").replace("Z", "+00:00"))
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=UTC)
            link_active = exp >= datetime.now(UTC)
        except ValueError:
            link_active = False

    cr = job.get("completion_result") if isinstance(job.get("completion_result"), dict) else {}
    handover_url = cr.get("handover_url") if link_active else None
    issues = handover_readiness_issues(svc, workspace_id, job)
    return {
        "handover_url": handover_url,
        "expires_at": expires_at if link_active else None,
        "link_active": bool(handover_url and link_active),
        "document_status": "signed" if job.get("customer_signed_at") else ("issued" if job.get("status") == "completed" else "draft"),
        "ready_for_final": len(issues) == 0,
        "issues": issues,
    }

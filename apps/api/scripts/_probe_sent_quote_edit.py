"""Isolated LOCAL probe: sent-quote edit gates + revise vs public snapshot.

Creates a NEW quote only; does not touch existing business quotes beyond that.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT.parents[1] / ".env")
load_dotenv(ROOT / ".env")

API = "http://127.0.0.1:8000"
OUT = Path(__file__).with_name("_verify_out")
OUT.mkdir(exist_ok=True)
TOKEN_PATH = Path(__file__).with_name(".tmp_import_token")
PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
SIG = f"data:image/png;base64,{PNG}"


def main() -> int:
    email = os.environ.get("VERIFY_OWNER_EMAIL", "ilya.kerner@g1-group.com")
    os.environ["VERIFY_OWNER_EMAIL"] = email
    proc = subprocess.run(
        [sys.executable, str(Path(__file__).with_name("get_owner_token.py"))],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    sys.stdout.write(proc.stdout or "")
    if proc.returncode != 0:
        print("TOKEN_FAIL", proc.stderr[:400])
        return 1
    tok = TOKEN_PATH.read_text(encoding="utf-8").strip()
    h = {"Authorization": f"Bearer {tok}"}
    c = httpx.Client(timeout=60)
    me = c.get(f"{API}/api/v1/auth/session", headers=h).json()
    ws = (me.get("memberships") or [{}])[0].get("workspace_id")
    print("workspace", ws)
    customers = c.get(f"{API}/api/v1/workspaces/{ws}/customers", headers=h, params={"limit": 5}).json()
    items = customers if isinstance(customers, list) else (customers.get("items") or [])
    cust = next((x for x in items if x.get("id")), None)
    if not cust:
        print("NO_CUSTOMER")
        return 1

    create = c.post(
        f"{API}/api/v1/workspaces/{ws}/quotes",
        headers=h,
        json={
            "customer_id": cust["id"],
            "title": "AUDIT Sent-Edit Probe",
            "valid_until": (date.today() + timedelta(days=30)).isoformat(),
            "payment_terms": "שוטף +30",
            "general_terms": "תנאי אחריות לאימות.",
        },
    )
    print("create", create.status_code, create.text[:200])
    if create.status_code not in (200, 201):
        return 1
    q = create.json()
    qid = q["id"]
    print("qid", qid, "number", q.get("number"), "version", q.get("version"), "status", q.get("status"))

    add = c.post(
        f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/items",
        headers=h,
        json={"name": "מצלמת IP", "qty": 4, "unit_price": 290, "item_type": "custom"},
    )
    print("add_item", add.status_code)
    add2 = c.post(
        f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/items",
        headers=h,
        json={"name": "NVR", "qty": 1, "unit_price": 1690, "item_type": "custom"},
    )
    items_live = (add2.json() or {}).get("items") or []
    cam = next((x for x in items_live if "מצלמ" in str(x.get("name") or "")), items_live[0])
    c.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/recalculate", headers=h)
    send = c.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/send", headers=h)
    print("send", send.status_code, (send.json() or {}).get("status"), "v", (send.json() or {}).get("version"))
    sh = c.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/share", headers=h)
    print("share", sh.status_code)
    token = (sh.json() or {}).get("public_token") or ""
    pub1 = c.get(f"{API}/api/v1/public/quotes/{token}").json()
    lines1 = [x.get("name") for x in (pub1.get("items") or [])]
    total1 = pub1.get("total_gross")
    print("public_v1_lines", lines1, "total", total1, "version", pub1.get("version"))

    # Attempt mutate while SENT — must fail
    del_sent = c.delete(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/items/{cam['id']}", headers=h)
    print("delete_while_sent", del_sent.status_code, del_sent.text[:180])
    patch_sent = c.patch(
        f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/items/{cam['id']}",
        headers=h,
        json={"qty": 1},
    )
    print("patch_item_while_sent", patch_sent.status_code, patch_sent.text[:180])
    patch_q = c.patch(
        f"{API}/api/v1/workspaces/{ws}/quotes/{qid}",
        headers=h,
        json={"title": "SHOULD_FAIL"},
    )
    print("patch_quote_while_sent", patch_q.status_code, patch_q.text[:180])

    live_after = c.get(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}", headers=h).json()
    print(
        "live_after_failed_edits",
        live_after.get("status"),
        live_after.get("title"),
        "items",
        len(live_after.get("items") or []),
        "total",
        live_after.get("total_gross"),
    )
    pub1b = c.get(f"{API}/api/v1/public/quotes/{token}").json()
    print(
        "public_unchanged_after_failed_edits",
        [x.get("name") for x in (pub1b.get("items") or [])],
        pub1b.get("total_gross") == total1,
    )

    # Revise → same id, draft, version+1; then delete camera
    rev = c.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/revise", headers=h, json={"reason": "audit"})
    print("revise", rev.status_code, (rev.json() or {}).get("status"), "v", (rev.json() or {}).get("version"))
    live_rev = c.get(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}", headers=h).json()
    cam2 = next((x for x in (live_rev.get("items") or []) if "מצלמ" in str(x.get("name") or "")), None)
    if cam2:
        dele = c.delete(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/items/{cam2['id']}", headers=h)
        print("delete_after_revise", dele.status_code)
    c.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/recalculate", headers=h)
    live_v2 = c.get(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}", headers=h).json()
    print(
        "live_v2",
        live_v2.get("status"),
        "v",
        live_v2.get("version"),
        "items",
        [x.get("name") for x in (live_v2.get("items") or [])],
        "total",
        live_v2.get("total_gross"),
    )

    pub_old = c.get(f"{API}/api/v1/public/quotes/{token}")
    pub_old_body = pub_old.json() if pub_old.status_code == 200 else {}
    print(
        "old_public_after_revise",
        pub_old.status_code,
        "superseded",
        pub_old_body.get("superseded"),
        "can_approve",
        pub_old_body.get("can_approve"),
        "items",
        [x.get("name") for x in (pub_old_body.get("items") or [])],
        "total",
        pub_old_body.get("total_gross"),
        "version",
        pub_old_body.get("version"),
    )

    # Remint share while still draft? should require completeness; then send v2
    send2 = c.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/send", headers=h)
    print("send_v2", send2.status_code, (send2.json() or {}).get("status"), "v", (send2.json() or {}).get("version"))
    sh2 = c.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/share", headers=h)
    tok2 = (sh2.json() or {}).get("public_token") or ""
    pub2 = c.get(f"{API}/api/v1/public/quotes/{tok2}").json() if sh2.status_code == 200 else {}
    print(
        "public_v2",
        [x.get("name") for x in (pub2.get("items") or [])],
        "total",
        pub2.get("total_gross"),
        "version",
        pub2.get("version"),
    )

    report = {
        "qid": qid,
        "delete_while_sent": del_sent.status_code,
        "patch_while_sent": patch_sent.status_code,
        "public_v1_total": total1,
        "public_v1_lines": lines1,
        "old_public_after_revise": {
            "status_code": pub_old.status_code,
            "superseded": pub_old_body.get("superseded"),
            "items": [x.get("name") for x in (pub_old_body.get("items") or [])],
            "total": pub_old_body.get("total_gross"),
        },
        "live_v2_items": [x.get("name") for x in (live_v2.get("items") or [])],
        "live_v2_total": live_v2.get("total_gross"),
        "public_v2_items": [x.get("name") for x in (pub2.get("items") or [])],
        "public_v2_total": pub2.get("total_gross"),
    }
    (OUT / "sent_quote_edit_probe.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print("WROTE", OUT / "sent_quote_edit_probe.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

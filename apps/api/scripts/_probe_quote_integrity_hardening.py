"""Isolated LOCAL probe: write-once snapshot + remint + revise + public compare.

Uses VERIFY_OWNER_EMAIL. Creates a throwaway quote only — does not mutate prior business quotes.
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

API = os.environ.get("API_BASE", "http://127.0.0.1:8000")
OUT = Path(__file__).with_name("_verify_out")
OUT.mkdir(exist_ok=True)
TOKEN_PATH = Path(__file__).with_name(".tmp_import_token")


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
        print("TOKEN_FAIL", (proc.stderr or "")[:400])
        return 1

    tok = TOKEN_PATH.read_text(encoding="utf-8").strip()
    h = {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}
    out: dict = {}

    with httpx.Client(timeout=60.0) as api:
        me = api.get(f"{API}/api/v1/auth/session", headers=h).json()
        ws = (me.get("memberships") or [{}])[0].get("workspace_id")
        print("workspace", ws)
        out["workspace"] = ws
        customers = api.get(f"{API}/api/v1/workspaces/{ws}/customers", headers=h, params={"limit": 5}).json()
        items = customers if isinstance(customers, list) else (customers.get("items") or [])
        cust = next((x for x in items if x.get("id")), None)
        if not cust:
            print("NO_CUSTOMER")
            return 1

        create = api.post(
            f"{API}/api/v1/workspaces/{ws}/quotes",
            headers=h,
            json={
                "customer_id": cust["id"],
                "title": "Integrity Hardening Probe",
                "valid_until": (date.today() + timedelta(days=30)).isoformat(),
                "payment_terms": "שוטף +30",
                "warranty": "12 חודשים",
                "general_terms": "תנאי בדיקה לאימות שלמות גרסאות.",
            },
        )
        print("create", create.status_code, create.text[:200])
        if create.status_code not in (200, 201):
            return 1
        quote = create.json()
        qid = quote["id"]
        out["qid"] = qid
        out["number"] = quote.get("number")

        for desc, price in (("מצלמת IP", 1000), ("NVR", 700)):
            add = api.post(
                f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/items",
                headers=h,
                json={"description": desc, "name": desc, "qty": 1, "unit_price": price, "item_type": "custom"},
            )
            if add.status_code not in (200, 201):
                print("add_fail", add.status_code, add.text[:300])
                return 1

        sent = api.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/send", headers=h)
        print("send", sent.status_code)
        if sent.status_code != 200:
            print(sent.text[:400])
            return 1
        sent_body = sent.json()
        tok1 = sent_body["public_token"]
        out["token_v1"] = tok1

        pub1 = api.get(f"{API}/api/v1/public/quotes/{tok1}")
        pub1.raise_for_status()
        p1 = pub1.json()
        lines1 = [i.get("description") or i.get("name") for i in p1.get("items") or []]
        total1 = float(p1.get("total_gross") or 0)
        out["public_v1"] = {
            "lines": lines1,
            "total": total1,
            "version": p1.get("access_version"),
            "system_summary": p1.get("system_summary"),
        }

        remint = api.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/share", headers=h)
        print("remint", remint.status_code)
        remint.raise_for_status()
        pub1b = api.get(f"{API}/api/v1/public/quotes/{tok1}")
        pub1b.raise_for_status()
        p1b = pub1b.json()
        lines1b = [i.get("description") or i.get("name") for i in p1b.get("items") or []]
        total1b = float(p1b.get("total_gross") or 0)
        out["after_remint_unchanged"] = lines1b == lines1 and total1b == total1

        revise = api.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/revise", headers=h)
        print("revise", revise.status_code, revise.json().get("version"), revise.json().get("status"))
        revise.raise_for_status()

        live = api.get(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}", headers=h)
        live.raise_for_status()
        live_items = live.json().get("items") or []
        cam = next(i for i in live_items if "מצלמ" in str(i.get("description") or i.get("name") or ""))
        deleted = api.delete(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/items/{cam['id']}", headers=h)
        print("delete_v2", deleted.status_code)
        deleted.raise_for_status()

        pub_old = api.get(f"{API}/api/v1/public/quotes/{tok1}")
        pub_old.raise_for_status()
        po = pub_old.json()
        out["old_after_revise_edit"] = {
            "superseded": po.get("superseded"),
            "can_approve": po.get("can_approve"),
            "lines": [i.get("description") or i.get("name") for i in po.get("items") or []],
            "total": float(po.get("total_gross") or 0),
            "system_summary": po.get("system_summary"),
        }
        out["v1_preserved"] = (
            out["old_after_revise_edit"]["lines"] == lines1 and out["old_after_revise_edit"]["total"] == total1
        )

        patch = api.patch(
            f"{API}/api/v1/workspaces/{ws}/quotes/{qid}",
            headers=h,
            json={
                "payment_terms": "שוטף +30",
                "warranty": "12 חודשים",
                "general_terms": "תנאי בדיקה לאימות שלמות גרסאות.",
                "title": "Integrity Hardening Probe v2",
            },
        )
        patch.raise_for_status()
        sent2 = api.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/send", headers=h)
        print("send_v2", sent2.status_code)
        if sent2.status_code != 200:
            print(sent2.text[:400])
            return 1
        tok2 = sent2.json()["public_token"]
        pub2 = api.get(f"{API}/api/v1/public/quotes/{tok2}")
        pub2.raise_for_status()
        p2 = pub2.json()
        out["public_v2"] = {
            "lines": [i.get("description") or i.get("name") for i in p2.get("items") or []],
            "total": float(p2.get("total_gross") or 0),
            "version": p2.get("access_version"),
        }

        remint2 = api.post(f"{API}/api/v1/workspaces/{ws}/quotes/{qid}/share", headers=h)
        remint2.raise_for_status()
        pub_old2 = api.get(f"{API}/api/v1/public/quotes/{tok1}")
        pub_old2.raise_for_status()
        out["v1_after_v2_remint"] = {
            "lines": [i.get("description") or i.get("name") for i in pub_old2.json().get("items") or []],
            "total": float(pub_old2.json().get("total_gross") or 0),
        }
        out["v1_still_preserved"] = out["v1_after_v2_remint"]["lines"] == lines1

        pdf1 = api.get(f"{API}/api/v1/public/quotes/{tok1}/pdf")
        pdf2 = api.get(f"{API}/api/v1/public/quotes/{tok2}/pdf")
        out["pdf_v1_ok"] = pdf1.status_code == 200 and pdf1.headers.get("content-type", "").startswith(
            "application/pdf"
        )
        out["pdf_v2_ok"] = pdf2.status_code == 200 and pdf2.headers.get("content-type", "").startswith(
            "application/pdf"
        )
        out["pdf_v1_bytes"] = len(pdf1.content) if pdf1.status_code == 200 else 0
        out["pdf_v2_bytes"] = len(pdf2.content) if pdf2.status_code == 200 else 0

    out_path = OUT / "quote_integrity_hardening_probe.json"
    out_path.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print("WROTE", out_path)
    print(json.dumps(out, ensure_ascii=False, indent=2))

    ok = (
        out.get("after_remint_unchanged")
        and out.get("v1_preserved")
        and out.get("v1_still_preserved")
        and out.get("pdf_v1_ok")
        and out.get("pdf_v2_ok")
        and out["public_v2"]["lines"] != out["public_v1"]["lines"]
    )
    print("PROBE", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())

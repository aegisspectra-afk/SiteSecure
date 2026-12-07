"""Legal template catalog + snapshot immutability for dual-page handover."""

from app.handover_legal import (
    STATUS_APPROVED,
    STATUS_PENDING,
    catalog_versions,
    public_legal_projection,
    resolve_active_version,
    snapshot_legal_template,
)


def test_builtin_draft_is_pending_not_approved():
    active = resolve_active_version()
    assert active["status"] == STATUS_PENDING
    assert active["version"] == "1.0.0-draft"
    snap = snapshot_legal_template(active)
    assert snap["approved"] is False
    assert snap["requires_legal_review"] is True
    assert len(snap["sections"]) == 6
    assert "SITE SECURE" in snap["sections"][3]["body"]
    assert "פלטפורמה טכנולוגית" in snap["sections"][3]["body"]


def test_only_approved_workspace_version_becomes_active():
    settings = {
        "branding": {
            "handover": {
                "legal": {
                    "active_version": "2.0.0",
                    "versions": [
                        {
                            "version": "2.0.0",
                            "status": "draft",
                            "title_he": "טיוטה",
                            "sections": [
                                {"id": "a", "heading": "סעיף", "body": "טקסט טיוטה"},
                            ],
                        }
                    ],
                }
            }
        }
    }
    # Draft cannot be active even if pointed at.
    active = resolve_active_version(settings)
    assert active["version"] == "1.0.0-draft"
    assert active["status"] == STATUS_PENDING

    settings["branding"]["handover"]["legal"]["versions"][0]["status"] = STATUS_APPROVED
    settings["branding"]["handover"]["legal"]["versions"][0]["sections"][0]["body"] = "נוסח מאושר"
    active2 = resolve_active_version(settings)
    assert active2["version"] == "2.0.0"
    assert active2["status"] == STATUS_APPROVED
    snap = snapshot_legal_template(active2)
    assert snap["approved"] is True
    assert snap["requires_legal_review"] is False


def test_snapshot_freeze_survives_catalog_change():
    snap = snapshot_legal_template()
    frozen_body = snap["sections"][0]["body"]
    # Mutating catalog must not alter an already frozen snapshot object.
    catalog = catalog_versions()
    catalog[0]["sections"][0]["body"] = "CHANGED AFTER SNAPSHOT"
    assert snap["sections"][0]["body"] == frozen_body
    pub = public_legal_projection(snap)
    assert pub is not None
    assert pub["sections"][0]["body"] == frozen_body
    assert pub["approved"] is False

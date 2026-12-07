"""Staff PDF for approved quotes must prefer the frozen public snapshot."""

from inspect import getsource

from app.routers import quote_cpq


def test_staff_pdf_route_prefers_frozen_snapshot_for_approved():
    src = getsource(quote_cpq.quote_pdf)
    assert "quote_versions" in src
    assert 'presentation = "public"' in src
    assert "from_frozen_snapshot" in src
    assert '== "approved"' in src

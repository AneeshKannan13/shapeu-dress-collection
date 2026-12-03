"""
Tests for Free Open-Source FASHN VTON v1.5 Virtual Fitting Studio (+ optional fashn_api),
My Colour Palette, Session Isolation, Spending Limits, Admin AI Fashion Studio RBAC, and Cart Integration.
"""
import io
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(REPO_ROOT))

TEST_DB_FILE = BACKEND_DIR / "test_tryon.db"
TEST_MEDIA_DIR = BACKEND_DIR / "storage" / "test_tryon_uploads"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_FILE.as_posix()}"
os.environ["LOCAL_STORAGE_PATH"] = str(TEST_MEDIA_DIR)
os.environ["AI_SERVICE_URL"] = ""
os.environ["TRYON_PROVIDER"] = "fashn_vton_1_5"
os.environ["FASHN_API_KEY"] = ""

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.models import Role, User, UserRole
from app.services.audit import ensure_default_roles
from app.services.colour_engine.engine import analyze_ephemeral_selfie


def _make_photo_bytes(rgb=(210, 175, 145), size=(360, 480), fmt="JPEG") -> bytes:
    img = Image.new("RGB", size, (238, 232, 224))
    draw = ImageDraw.Draw(img)
    # Draw simple head + torso shape for deterministic CV & image validation tests
    draw.ellipse([130, 40, 230, 145], fill=rgb)
    draw.rectangle([105, 155, 255, 420], fill=(150, 110, 140))
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture(scope="module")
def tryon_env():
    if TEST_DB_FILE.exists():
        TEST_DB_FILE.unlink()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    ensure_default_roles(db)
    admin = User(
        email="tryonadmin@shapeu.example.com",
        full_name="TryOn Admin",
        password_hash=hash_password("AdminPass@2026"),
        is_active=True,
    )
    db.add(admin)
    db.flush()
    super_role = db.query(Role).filter(Role.name == "Super Admin").first()
    db.add(UserRole(user_id=admin.id, role_id=super_role.id))
    db.commit()
    admin_id = admin.id
    admin_email = admin.email
    db.close()

    with TestClient(app) as tc:
        tok = create_access_token(subject=admin_id, roles=["Super Admin"], extra={"email": admin_email})
        h = {"Authorization": f"Bearer {tok}"}

        # Create category + two products (one approved maxi dress, one layered festive 3-piece needing testing)
        cat_maxi = tc.post("/api/v1/admin/categories", headers=h, json={"name": "Maxi Dresses", "slug": "maxi-dresses"}).json()
        cat_3pc = tc.post("/api/v1/admin/categories", headers=h, json={"name": "Three-Piece Sets", "slug": "three-piece-sets"}).json()

        p_ok = tc.post(
            "/api/v1/admin/products",
            headers=h,
            json={
                "name": "Lavender Silk Maxi",
                "sku": "SHU-TRY-001",
                "category_id": cat_maxi["id"],
                "mrp_paise": 249900,
                "selling_price_paise": 179900,
                "status": "published",
                "variants": [
                    {
                        "sku": "SHU-TRY-001-LAV-M",
                        "size": "M",
                        "colour_name": "Soft Lavender",
                        "colour_hex": "#C5B4D6",
                        "mrp_paise": 249900,
                        "selling_price_paise": 179900,
                        "stock_quantity": 6,
                        "is_available": True,
                    },
                    {
                        "sku": "SHU-TRY-001-ROS-M",
                        "size": "M",
                        "colour_name": "Dusty Rose",
                        "colour_hex": "#C69B98",
                        "mrp_paise": 249900,
                        "selling_price_paise": 179900,
                        "stock_quantity": 4,
                        "is_available": True,
                    },
                ],
            },
        ).json()

        img_res = tc.post(
            f"/api/v1/admin/products/{p_ok['id']}/images",
            headers=h,
            data={"view_type": "front", "is_primary": "true", "run_ai": "true"},
            files={"file": ("garment.png", _make_photo_bytes((197, 180, 214), fmt="PNG"), "image/png")},
        )
        assert img_res.status_code == 201

        p_layered = tc.post(
            "/api/v1/admin/products",
            headers=h,
            json={
                "name": "Zari Layered Lehenga Set",
                "sku": "SHU-TRY-002",
                "category_id": cat_3pc["id"],
                "mrp_paise": 399900,
                "selling_price_paise": 329900,
                "status": "published",
                "variants": [
                    {
                        "sku": "SHU-TRY-002-M",
                        "size": "M",
                        "colour_name": "Burgundy",
                        "colour_hex": "#561D2A",
                        "mrp_paise": 399900,
                        "selling_price_paise": 329900,
                        "stock_quantity": 3,
                        "is_available": True,
                    }
                ],
            },
        ).json()
        # Mark layered product unapproved until custom tested
        tc.patch(
            f"/api/admin/products/{p_layered['id']}/try-on",
            headers=h,
            json={"virtual_tryon_enabled": True, "tryon_approved": False, "fashn_category": "one-pieces"},
        )

        yield {"client": tc, "admin_headers": h, "product_ok": p_ok, "product_layered": p_layered}

    engine.dispose()
    if TEST_DB_FILE.exists():
        try:
            TEST_DB_FILE.unlink()
        except OSError:
            pass


def test_invalid_photo_and_unapproved_garment_blocked(tryon_env):
    tc: TestClient = tryon_env["client"]
    p_ok = tryon_env["product_ok"]
    p_layered = tryon_env["product_layered"]
    sess_h = {"X-Session-Token": "guest-session-alpha"}

    # Missing consent
    res = tc.post(
        "/api/try-on/generate",
        headers=sess_h,
        data={"product_id": p_ok["id"], "consent_confirmed": "false", "adult_self_confirmed": "true"},
        files={"file": ("selfie.jpg", _make_photo_bytes(), "image/jpeg")},
    )
    assert res.status_code == 400

    # Corrupted / non-image file
    res_bad = tc.post(
        "/api/try-on/generate",
        headers=sess_h,
        data={"product_id": p_ok["id"], "consent_confirmed": "true", "adult_self_confirmed": "true"},
        files={"file": ("bad.jpg", b"not-a-valid-jpeg-payload", "image/jpeg")},
    )
    assert res_bad.status_code == 400

    # Unsupported / unapproved layered garment
    res_layered = tc.post(
        "/api/try-on/generate",
        headers=sess_h,
        data={"product_id": p_layered["id"], "consent_confirmed": "true", "adult_self_confirmed": "true"},
        files={"file": ("selfie.jpg", _make_photo_bytes(), "image/jpeg")},
    )
    assert res_layered.status_code == 400
    assert "testing" in res_layered.json()["detail"].lower()


def test_tryon_generation_polling_isolation_save_delete_and_cart(tryon_env):
    tc: TestClient = tryon_env["client"]
    p_ok = tryon_env["product_ok"]
    var_lav = p_ok["variants"][0]
    sess_a = {"X-Session-Token": "customer-session-A"}
    sess_b = {"X-Session-Token": "customer-session-B"}

    # 1) Quota must confirm zero-payment open-source engine even without FASHN_API_KEY
    q_res = tc.get("/api/try-on/quota", headers=sess_a)
    assert q_res.status_code == 200
    q_data = q_res.json()
    assert q_data["api_configured"] is True
    assert q_data["requires_payment"] is False
    assert q_data["provider"] == "fashn_vton_1_5"

    webp_bytes = _make_photo_bytes(rgb=(190, 160, 140), size=(96, 128), fmt="WEBP")

    class FakeStreamResponse:
        status_code = 200

        def __init__(self, lines):
            self._lines = lines

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def iter_lines(self):
            for ln in self._lines:
                yield ln

    # Mock Gradio 5 FASHN VTON v1.5 Space HTTP client cleanly
    class FakeFreeVtonClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None, files=None):
            if url.endswith("/gradio_api/upload"):
                return httpx.Response(200, json=["/tmp/gradio/person.jpg", "/tmp/gradio/garment.jpg"])
            assert url.endswith("/gradio_api/call/try_on")
            assert len(json["data"]) == 8
            return httpx.Response(200, json={"event_id": "ev-vton-101"})

        def stream(self, method, url, headers=None, timeout=None):
            payload = json.dumps([{"url": "https://merve-fashn-vton-1-5.hf.space/gradio_api/file=/tmp/out.webp"}])
            return FakeStreamResponse(
                [
                    "event: generating",
                    "data: null",
                    "event: complete",
                    f"data: {payload}",
                ]
            )

        def get(self, url, headers=None):
            if url.endswith("/tmp/out.webp"):
                return httpx.Response(200, headers={"content-type": "image/webp"}, content=webp_bytes)
            return httpx.Response(200, content=b"ok")

    with patch("app.services.fashn_tryon.httpx.Client", FakeFreeVtonClient):
        gen = tc.post(
            "/api/try-on/generate",
            headers=sess_a,
            data={
                "product_id": p_ok["id"],
                "variant_id": var_lav["id"],
                "consent_confirmed": "true",
                "adult_self_confirmed": "true",
            },
            files={"file": ("model.jpg", _make_photo_bytes(), "image/jpeg")},
        )
        assert gen.status_code == 202
        job_id = gen.json()["job_id"]
        assert gen.json()["status"] in ("starting", "in_queue", "processing")

        # Session B MUST NOT be able to view Session A's generation (customer session isolation)
        iso = tc.get(f"/api/try-on/status/{job_id}", headers=sess_b)
        assert iso.status_code == 403

        # SSE stream completes with free base64 WebP result and zero cost
        st1 = tc.get(f"/api/try-on/status/{job_id}", headers=sess_a)
        assert st1.status_code == 200
        assert st1.json()["status"] == "completed"
        assert st1.json()["result_image_url"].startswith("data:image/webp;base64,")

        # Save look privately with consent
        sv = tc.post(f"/api/try-on/session/{job_id}/save", headers=sess_a, data={"save_consent": "true"})
        assert sv.status_code == 200
        assert sv.json()["result_saved_privately"] is True

        # Cart integration preserving exact variant & price
        atc = tc.post(
            "/api/v1/cart/items",
            headers=sess_a,
            json={"product_id": p_ok["id"], "variant_id": var_lav["id"], "quantity": 1},
        )
        assert atc.status_code == 200
        assert atc.json()["item_count"] == 1

        # Delete session & temporary results
        dl = tc.delete(f"/api/try-on/session/{job_id}", headers=sess_a)
        assert dl.status_code == 200
        after_dl = tc.get(f"/api/try-on/status/{job_id}", headers=sess_a)
        assert after_dl.status_code == 404


def test_out_of_credits_and_missing_key_never_fake_success(tryon_env):
    tc: TestClient = tryon_env["client"]
    p_ok = tryon_env["product_ok"]
    admin_h = tryon_env["admin_headers"]
    sess_c = {"X-Session-Token": "customer-session-C"}

    # Temporarily switch to commercial fashn_api with empty key -> must never fake success
    sw = tc.patch(
        "/api/admin/ai/settings",
        headers=admin_h,
        json={"tryon_provider": "fashn_api", "fashn_model_name": "tryon-v1.6"},
    )
    assert sw.status_code == 200

    res_no_key = tc.post(
        "/api/try-on/generate",
        headers=sess_c,
        data={"product_id": p_ok["id"], "consent_confirmed": "true", "adult_self_confirmed": "true"},
        files={"file": ("c0.jpg", _make_photo_bytes(), "image/jpeg")},
    )
    assert res_no_key.status_code == 503

    class FakeOutOfCreditsClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            return httpx.Response(429, json={"error": "OutOfCredits", "message": "No credits remaining"})

    try:
        with patch.dict(os.environ, {"FASHN_API_KEY": "test-fashn-server-secret"}):
            get_settings.cache_clear()
            with patch("app.services.fashn_tryon.httpx.Client", FakeOutOfCreditsClient):
                res = tc.post(
                    "/api/try-on/generate",
                    headers=sess_c,
                    data={"product_id": p_ok["id"], "consent_confirmed": "true", "adult_self_confirmed": "true"},
                    files={"file": ("c.jpg", _make_photo_bytes(), "image/jpeg")},
                )
                assert res.status_code == 429
                assert "credits" in res.json()["detail"].lower()
    finally:
        get_settings.cache_clear()
        tc.patch(
            "/api/admin/ai/settings",
            headers=admin_h,
            json={"tryon_provider": "fashn_vton_1_5", "fashn_model_name": "fashn-v1.5"},
        )


def test_admin_ai_fashion_studio_permissions_settings_and_analytics(tryon_env):
    tc: TestClient = tryon_env["client"]
    admin_h = tryon_env["admin_headers"]

    # Non-admin denied access to AI Fashion Studio admin endpoints
    unauth = tc.get("/api/admin/ai/analytics")
    assert unauth.status_code == 401

    cfg = tc.patch(
        "/api/admin/ai/settings",
        headers=admin_h,
        json={"fashn_generation_mode": "quality", "tryon_daily_limit_per_customer": 5, "tryon_daily_spend_limit_usd": 20.0},
    )
    assert cfg.status_code == 200
    assert cfg.json()["fashn_generation_mode"] == "quality"
    assert cfg.json()["tryon_daily_limit_per_customer"] == 5

    ana = tc.get("/api/admin/ai/analytics", headers=admin_h)
    assert ana.status_code == 200
    body = ana.json()
    assert body["total_requests"] >= 1
    assert body["successful_generations"] >= 1


def test_my_colour_palette_under_different_lighting_conditions(tryon_env):
    tc: TestClient = tryon_env["client"]
    p_ok = tryon_env["product_ok"]

    # Balanced daylight vs dim lighting vs warm indoor lighting cast
    balanced = analyze_ephemeral_selfie(_make_photo_bytes(rgb=(210, 175, 145)))
    dim = analyze_ephemeral_selfie(_make_photo_bytes(rgb=(55, 48, 44)))
    assert balanced["lighting_quality"] in ("balanced", "bright", "warm_cast", "cool_cast")
    assert dim["confidence_level"] == "low"
    assert "lighting" in dim["lighting_notice"].lower()

    # Endpoint /api/colour/analyse with photo upload + consent
    res = tc.post(
        "/api/colour/analyse",
        headers={"X-Session-Token": "colour-user-1"},
        data={"product_id": p_ok["id"], "consent_confirmed": "true", "save_profile": "true"},
        files={"file": ("face.jpg", _make_photo_bytes(rgb=(212, 175, 140)), "image/jpeg")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["selected_dress_analysis"]["label"] in (
        "Recommended shade",
        "Soft contrast",
        "Bold contrast",
        "Explore this colour",
        "Personal preference",
    )
    assert data["photo_analysis"]["confidence_level"] in ("high", "medium", "low")

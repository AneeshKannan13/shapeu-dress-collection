"""
Comprehensive unit, integration, CV/AI, and end-to-end API tests for SHAPE U – Dress Collection.
Covers all Section 19 testing requirements.
"""
import hashlib
import hmac
import io
import os
import sys
from pathlib import Path
import pyotp
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

# Ensure backend and repo root are on path
BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(REPO_ROOT))

# Configure isolated test SQLite database & storage before importing app
TEST_DB_FILE = BACKEND_DIR / "test_shapeu.db"
TEST_MEDIA_DIR = BACKEND_DIR / "storage" / "test_uploads"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_FILE.as_posix()}"
os.environ["LOCAL_STORAGE_PATH"] = str(TEST_MEDIA_DIR)
os.environ["AI_SERVICE_URL"] = ""  # Run real in-process OpenCV/K-Means/CIEDE2000 engine
os.environ["RAZORPAY_KEY_SECRET"] = "test_rzp_secret_key"
os.environ["RAZORPAY_WEBHOOK_SECRET"] = "test_rzp_webhook_secret"

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.main import app
from app.models.models import Role, User, UserRole
from app.services.audit import ensure_default_roles
from ai_service.app.colour_science import ciede2000, rgb_to_lab


def _make_garment_png(garment_rgb=(197, 180, 214), bg_rgb=(250, 247, 240)) -> bytes:
    """Create a realistic studio garment test image (e.g. Soft Lavender dress on warm ivory backdrop)."""
    img = Image.new("RGB", (300, 400), bg_rgb)
    draw = ImageDraw.Draw(img)
    # Optional skin-toned neck/arm strip to confirm skin exclusion works
    draw.rectangle([125, 45, 175, 85], fill=(215, 165, 130))
    # Central garment polygon
    draw.polygon([(95, 95), (205, 95), (245, 360), (55, 360)], fill=garment_rgb)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture(scope="module")
def client():
    if TEST_DB_FILE.exists():
        TEST_DB_FILE.unlink()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    ensure_default_roles(db)

    # Create Super Admin & Analyst for RBAC testing
    def _add_staff(email: str, name: str, role_name: str, pwd: str):
        u = User(email=email, full_name=name, password_hash=hash_password(pwd), is_active=True)
        db.add(u)
        db.flush()
        r = db.query(Role).filter(Role.name == role_name).first()
        db.add(UserRole(user_id=u.id, role_id=r.id))
        db.commit()
        return u

    _add_staff("superadmin@shapeu.example.com", "Super Admin", "Super Admin", "SuperSecure#2026")
    _add_staff("analyst@shapeu.example.com", "Store Analyst", "Analyst", "AnalystSecure#2026")
    db.close()

    with TestClient(app) as tc:
        yield tc

    engine.dispose()
    if TEST_DB_FILE.exists():
        TEST_DB_FILE.unlink()


def _login(client: TestClient, email: str, password: str, require_admin: bool = False, mfa_code: str = None):
    payload = {"email": email, "password": password, "require_admin": require_admin}
    if mfa_code:
        payload["mfa_code"] = mfa_code
    res = client.post("/api/v1/auth/login", json=payload)
    return res


def test_ciede2000_colour_science_unit():
    lab_same = rgb_to_lab((197, 180, 214))
    assert ciede2000(lab_same, lab_same) == pytest.approx(0.0, abs=1e-6)
    lab_black = rgb_to_lab((20, 20, 20))
    lab_white = rgb_to_lab((250, 247, 240))
    assert ciede2000(lab_black, lab_white) > 75.0


def test_customer_auth_and_profile_lifecycle(client: TestClient):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "priya@example.com",
            "password": "StrongPassword123",
            "full_name": "Priya Natarajan",
            "phone": "+919876543210",
            "preferred_language": "ta",
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["preferred_language"] == "ta"

    # Customer must be blocked from admin endpoints (RBAC security check)
    forbidden = client.get("/api/v1/admin/overview", headers=headers)
    assert forbidden.status_code == 403

    # Add delivery address
    addr = client.post(
        "/api/v1/auth/addresses",
        headers=headers,
        json={
            "label": "Home",
            "recipient_name": "Priya Natarajan",
            "phone": "+919876543210",
            "line1": "14 Anna Salai",
            "city": "Chennai",
            "state": "Tamil Nadu",
            "pin_code": "600002",
            "is_default": True,
        },
    )
    assert addr.status_code == 201


def test_admin_rbac_and_mfa(client: TestClient):
    # Analyst can read overview but CANNOT create products
    analyst_login = _login(client, "analyst@shapeu.example.com", "AnalystSecure#2026", require_admin=True)
    assert analyst_login.status_code == 200
    analyst_headers = {"Authorization": f"Bearer {analyst_login.json()['access_token']}"}
    assert client.get("/api/v1/admin/overview", headers=analyst_headers).status_code == 200

    deny_create = client.post(
        "/api/v1/admin/products",
        headers=analyst_headers,
        json={"name": "Blocked", "sku": "BLK-1", "mrp_paise": 10000, "selling_price_paise": 9000},
    )
    assert deny_create.status_code == 403

    # Super Admin MFA setup, enable, login with TOTP, then disable
    sa_login = _login(client, "superadmin@shapeu.example.com", "SuperSecure#2026", require_admin=True)
    assert sa_login.status_code == 200
    sa_headers = {"Authorization": f"Bearer {sa_login.json()['access_token']}"}

    setup = client.post("/api/v1/auth/mfa/setup", headers=sa_headers)
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    code = pyotp.TOTP(secret).now()
    assert client.post("/api/v1/auth/mfa/enable", headers=sa_headers, json={"code": code}).status_code == 200

    # Login without MFA code must be rejected with 428
    no_mfa = _login(client, "superadmin@shapeu.example.com", "SuperSecure#2026", require_admin=True)
    assert no_mfa.status_code == 428
    # Login with valid MFA code succeeds
    with_mfa = _login(client, "superadmin@shapeu.example.com", "SuperSecure#2026", require_admin=True, mfa_code=pyotp.TOTP(secret).now())
    assert with_mfa.status_code == 200

    # Clean up MFA for subsequent tests
    assert client.post("/api/v1/auth/mfa/disable", headers=sa_headers, json={"code": pyotp.TOTP(secret).now()}).status_code == 200


def test_full_commerce_ai_checkout_payment_and_cancellation_flow(client: TestClient):
    sa_token = _login(client, "superadmin@shapeu.example.com", "SuperSecure#2026", require_admin=True).json()["access_token"]
    sa_headers = {"Authorization": f"Bearer {sa_token}"}

    # 1. Create Category
    cat_res = client.post(
        "/api/v1/admin/categories",
        headers=sa_headers,
        json={"name": "Three-Piece Sets", "slug": "three-piece-sets"},
    )
    assert cat_res.status_code == 201
    cat_id = cat_res.json()["id"]

    # 2. Create Product with Variant-Specific Prices (exact spec example: Lavender M 899, XL 949, XXL 999, Pink M 899)
    prod_res = client.post(
        "/api/v1/admin/products",
        headers=sa_headers,
        json={
            "name": "Lavender Kurta Set",
            "sku": "SHU-TEST-LAV",
            "category_id": cat_id,
            "fabric": "Cotton Silk",
            "occasion": "Festive",
            "mrp_paise": 129900,
            "selling_price_paise": 89900,
            "cost_price_paise": 50000,
            "status": "published",
            "variants": [
                {"sku": "LAV-M", "size": "M", "colour_name": "Soft Lavender", "colour_hex": "#C5B4D6", "mrp_paise": 129900, "selling_price_paise": 89900, "stock_quantity": 5},
                {"sku": "LAV-XL", "size": "XL", "colour_name": "Soft Lavender", "colour_hex": "#C5B4D6", "mrp_paise": 134900, "selling_price_paise": 94900, "stock_quantity": 3},
                {"sku": "LAV-XXL", "size": "XXL", "colour_name": "Soft Lavender", "colour_hex": "#C5B4D6", "mrp_paise": 139900, "selling_price_paise": 99900, "stock_quantity": 0},
                {"sku": "PNK-M", "size": "M", "colour_name": "Pink", "colour_hex": "#D47A8A", "mrp_paise": 129900, "selling_price_paise": 89900, "stock_quantity": 4},
            ],
        },
    )
    assert prod_res.status_code == 201, prod_res.text
    product = prod_res.json()
    product_id = product["id"]
    variants_by_sku = {v["sku"]: v for v in product["variants"]}

    # 3. Security Check: Reject invalid non-image upload
    bad_upload = client.post(
        f"/api/v1/admin/products/{product_id}/images",
        headers=sa_headers,
        files={"file": ("evil.png", b"<script>alert(1)</script>", "image/png")},
    )
    assert bad_upload.status_code == 400

    # 4. Upload real studio Lavender garment image -> automatic OpenCV + K-Means + CIEDE2000 colour analysis
    lav_bytes = _make_garment_png(garment_rgb=(197, 180, 214))
    img_res = client.post(
        f"/api/v1/admin/products/{product_id}/images",
        headers=sa_headers,
        files={"file": ("lavender.png", lav_bytes, "image/png")},
        data={"view_type": "front", "is_primary": "true", "run_ai": "true"},
    )
    assert img_res.status_code == 201, img_res.text
    ai_summary = img_res.json()["ai_analysis"]
    assert ai_summary is not None
    assert "Lavender" in ai_summary["dominant_colour_name"] or "Lilac" in ai_summary["dominant_colour_name"]
    assert ai_summary["colour_temperature"] == "cool"
    analysis_id = ai_summary["analysis_id"]

    # 5. Admin manual AI correction & approval
    override = client.patch(
        f"/api/v1/admin/ai/analyses/{analysis_id}",
        headers=sa_headers,
        json={
            "dominant_colour_name": "Soft Lavender",
            "dominant_hex": "#C5B4D6",
            "styling_explanation": "Lavender creates gentle harmony with cool undertones and crisp pastel contrast on deeper skin tones.",
            "approval_status": "approved",
        },
    )
    assert override.status_code == 200
    assert override.json()["dominant_colour_name"] == "Soft Lavender"

    # 6. Verify Product Detail: variant pricing, AI inclusive guidance (all 6 depths), WhatsApp wa.me link
    detail = client.get(f"/api/v1/products/{product['slug']}")
    assert detail.status_code == 200
    d = detail.json()
    assert d["ai_colour_intelligence"]["dominant_colour_name"] == "Soft Lavender"
    assert set(d["ai_colour_intelligence"]["skin_tone_guidance"].keys()) == {"Fair", "Light", "Medium", "Tan", "Deep", "Very Deep"}
    assert "https://wa.me/917708970473?text=" in d["default_whatsapp_url"]
    xl_variant = next(v for v in d["variants"] if v["sku"] == "LAV-XL")
    assert xl_variant["selling_price_paise"] == 94900

    # 7. Product filtering (undertone, size, colour, price)
    filtered = client.get("/api/v1/products?undertone=Cool&size=XL&min_price=800&max_price=1000")
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1

    # 8. Personal AI Colour Studio: Manual profile + Ephemeral selfie consent check
    no_consent = client.post(
        "/api/v1/colour-studio/selfie-analyze",
        files={"file": ("selfie.png", lav_bytes, "image/png")},
        data={"consent_confirmed": "false"},
    )
    assert no_consent.status_code == 400

    with_consent = client.post(
        "/api/v1/colour-studio/selfie-analyze",
        files={"file": ("selfie.png", _make_garment_png(garment_rgb=(180, 130, 98), bg_rgb=(180, 130, 98)), "image/png")},
        data={"consent_confirmed": "true"},
    )
    assert with_consent.status_code == 200
    assert "discarded" in with_consent.json()["privacy_notice"].lower()

    profile_res = client.post(
        "/api/v1/colour-studio/profile",
        headers={"X-Session-Token": "guest-colour-sess"},
        json={"skin_tone": "Deep", "undertone": "Cool", "contrast_preference": "Bold"},
    )
    assert profile_res.status_code == 200
    assert len(profile_res.json()["recommended_products"]) >= 1

    # 9. Coupon creation & Shopping Bag + Stock Limit Prevention
    assert client.post(
        "/api/v1/admin/coupons",
        headers=sa_headers,
        json={"code": "SAVE100", "discount_type": "fixed", "discount_value": 10000, "min_purchase_paise": 50000},
    ).status_code == 201

    cust_token = _login(client, "priya@example.com", "StrongPassword123").json()["access_token"]
    cust_headers = {"Authorization": f"Bearer {cust_token}"}

    # Attempt to add out-of-stock XXL variant must fail (409)
    oos = client.post(
        "/api/v1/cart/items",
        headers=cust_headers,
        json={"product_id": product_id, "variant_id": variants_by_sku["LAV-XXL"]["id"], "quantity": 1},
    )
    assert oos.status_code == 409

    # Add 2 units of LAV-XL (₹949 each)
    add_ok = client.post(
        "/api/v1/cart/items",
        headers=cust_headers,
        json={"product_id": product_id, "variant_id": variants_by_sku["LAV-XL"]["id"], "quantity": 2},
    )
    assert add_ok.status_code == 200
    assert add_ok.json()["subtotal_paise"] == 94900 * 2

    # Apply coupon SAVE100 (₹100 off)
    cp = client.post("/api/v1/cart/coupon", headers=cust_headers, json={"code": "SAVE100"})
    assert cp.status_code == 200
    assert cp.json()["discount_paise"] == 10000

    # 10. Checkout with Razorpay + Idempotency + HMAC Signature Verification + Stock Deduction
    chk = client.post(
        "/api/v1/checkout",
        headers=cust_headers,
        json={
            "customer_name": "Priya Natarajan",
            "customer_phone": "+919876543210",
            "email": "priya@example.com",
            "shipping_address": {
                "line1": "14 Anna Salai",
                "city": "Chennai",
                "state": "Tamil Nadu",
                "pin_code": "600002",
            },
            "payment_method": "razorpay",
            "idempotency_key": "idem-order-001",
        },
    )
    assert chk.status_code == 201, chk.text
    order = chk.json()["order"]
    rzp = chk.json()["razorpay"]
    assert order["status"] == "Pending Payment"

    # Reject forged Razorpay signature
    bad_sig = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "order_id": order["id"],
            "razorpay_order_id": rzp["order_id"],
            "razorpay_payment_id": "pay_fake123",
            "razorpay_signature": "forged_signature",
        },
    )
    assert bad_sig.status_code == 400

    # Verify with valid HMAC-SHA256 signature
    pay_id = "pay_valid_999"
    valid_sig = hmac.new(
        b"test_rzp_secret_key",
        f"{rzp['order_id']}|{pay_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    good_sig = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "order_id": order["id"],
            "razorpay_order_id": rzp["order_id"],
            "razorpay_payment_id": pay_id,
            "razorpay_signature": valid_sig,
        },
    )
    assert good_sig.status_code == 200
    assert good_sig.json()["order"]["status"] == "Confirmed"
    assert good_sig.json()["order"]["payment_status"] == "paid"

    # Confirm stock was deducted from 3 -> 1
    inv_after_pay = client.get("/api/v1/admin/inventory", headers=sa_headers).json()
    xl_inv = next(i for i in inv_after_pay if i["sku"] == "LAV-XL")
    assert xl_inv["stock_quantity"] == 1
    assert xl_inv["reserved_quantity"] == 0

    # 11. Order Cancellation restores stock 1 -> 3
    cancel_res = client.post(
        f"/api/v1/orders/{order['id']}/cancel",
        headers=cust_headers,
        json={"reason": "Changed size preference"},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "Cancelled"

    inv_after_cancel = client.get("/api/v1/admin/inventory", headers=sa_headers).json()
    xl_inv_restored = next(i for i in inv_after_cancel if i["sku"] == "LAV-XL")
    assert xl_inv_restored["stock_quantity"] == 3

    # 12. Real DB-derived Admin Overview & Audit Logs
    ov = client.get("/api/v1/admin/overview", headers=sa_headers)
    assert ov.status_code == 200
    assert ov.json()["total_orders"] == 1
    assert ov.json()["cancelled_orders"] == 1

    logs = client.get("/api/v1/admin/audit-logs", headers=sa_headers)
    assert logs.status_code == 200
    assert len(logs.json()) >= 4

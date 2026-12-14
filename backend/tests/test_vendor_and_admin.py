"""
Tests for Multi-Vendor Authentication, Vendor Product & Quantity Management,
Role Isolation, Auto-Generated SKU, and Admin Vendor Directory Visibility.
"""
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(REPO_ROOT))

TEST_DB_FILE = BACKEND_DIR / "test_vendor.db"
TEST_MEDIA_DIR = BACKEND_DIR / "storage" / "test_vendor_uploads"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_FILE.as_posix()}"
os.environ["LOCAL_STORAGE_PATH"] = str(TEST_MEDIA_DIR)
os.environ["AI_SERVICE_URL"] = ""

from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.main import app
from app.models.models import Category, Role, User, UserRole
from app.services.audit import ensure_default_roles


@pytest.fixture(scope="module")
def vendor_env():
    if TEST_DB_FILE.exists():
        TEST_DB_FILE.unlink()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    ensure_default_roles(db)

    admin_role = db.query(Role).filter(Role.name == "Super Admin").first()
    admin_email = "admin-vendor-suite@shapeu.com"
    admin = db.query(User).filter(User.email == admin_email).first()
    if not admin:
        admin = User(
            email=admin_email,
            full_name="SHAPE U Admin",
            password_hash=hash_password("AdminPass123!"),
            is_active=True,
            is_email_verified=True,
        )
        db.add(admin)
        db.flush()
        db.add(UserRole(user_id=admin.id, role_id=admin_role.id))

    cat = db.query(Category).filter(Category.slug == "vendor-test-kurtis").first()
    if not cat:
        cat = Category(name="Kurtis", slug="vendor-test-kurtis", is_active=True)
        db.add(cat)
    db.commit()
    cat_id = cat.id
    db.close()

    with TestClient(app) as tc:
        adm_login = tc.post(
            "/api/v1/auth/login",
            json={"email": admin_email, "password": "AdminPass123!", "require_admin": True},
        )
        assert adm_login.status_code == 200
        adm_headers = {"Authorization": f"Bearer {adm_login.json()['access_token']}"}
        yield {"client": tc, "admin_headers": adm_headers, "category_id": cat_id}

    engine.dispose()
    if TEST_DB_FILE.exists():
        try:
            TEST_DB_FILE.unlink()
        except OSError:
            pass


def test_customer_and_vendor_login_and_isolation(vendor_env):
    tc: TestClient = vendor_env["client"]

    # 1) Register Customer & verify rejected on vendor-only login
    cust_reg = tc.post(
        "/api/v1/auth/register",
        json={
            "email": "shopper1@example.com",
            "password": "Password123!",
            "full_name": "Meera Customer",
            "account_type": "customer",
        },
    )
    assert cust_reg.status_code == 201
    assert cust_reg.json()["user"]["is_vendor"] is False
    cust_h = {"Authorization": f"Bearer {cust_reg.json()['access_token']}"}

    bad_vendor_login = tc.post(
        "/api/v1/auth/login",
        json={"email": "shopper1@example.com", "password": "Password123!", "require_vendor": True},
    )
    assert bad_vendor_login.status_code == 403

    # Customer cannot call vendor portal API
    assert tc.get("/api/v1/vendor/products", headers=cust_h).status_code == 403

    # 2) Register Vendor A & Vendor B
    v1_reg = tc.post(
        "/api/v1/auth/register",
        json={
            "email": "kavya.boutique@example.com",
            "password": "Password123!",
            "full_name": "Kavya S",
            "phone": "9876543210",
            "account_type": "vendor",
            "store_name": "Kavya Silk Atelier",
            "city": "Chennai",
            "state": "Tamil Nadu",
        },
    )
    assert v1_reg.status_code == 201
    v1_user = v1_reg.json()["user"]
    assert v1_user["is_vendor"] is True
    assert v1_user["vendor_profile"]["store_name"] == "Kavya Silk Atelier"
    v1_h = {"Authorization": f"Bearer {v1_reg.json()['access_token']}"}

    v2_reg = tc.post(
        "/api/v1/auth/register",
        json={
            "email": "ananya.weaves@example.com",
            "password": "Password123!",
            "full_name": "Ananya R",
            "account_type": "vendor",
            "store_name": "Ananya Handlooms",
        },
    )
    assert v2_reg.status_code == 201
    v2_h = {"Authorization": f"Bearer {v2_reg.json()['access_token']}"}

    # Vendor cannot access Admin API
    assert tc.get("/api/v1/admin/vendors", headers=v1_h).status_code == 403

    # 3) Vendor A creates product without SKU (backend auto-generates unique SKU)
    prod_res = tc.post(
        "/api/v1/vendor/products",
        headers=v1_h,
        json={
            "name": "Madurai Sungudi Cotton Kurti",
            "category_id": vendor_env["category_id"],
            "fabric": "Pure Cotton",
            "mrp_paise": 169900,
            "selling_price_paise": 129900,
            "status": "published",
            "variants": [
                {
                    "size": "M",
                    "colour_name": "Crimson Red",
                    "colour_hex": "#9B1B30",
                    "mrp_paise": 169900,
                    "selling_price_paise": 129900,
                    "stock_quantity": 12,
                },
                {
                    "size": "L",
                    "colour_name": "Crimson Red",
                    "colour_hex": "#9B1B30",
                    "mrp_paise": 169900,
                    "selling_price_paise": 129900,
                    "stock_quantity": 8,
                },
            ],
        },
    )
    assert prod_res.status_code == 201
    prod = prod_res.json()
    assert prod["sku"].startswith("SHU-")
    assert prod["vendor_name"] == "Kavya Silk Atelier"
    assert prod["status_label"].startswith("Live on Store")
    assert len(prod["variants"]) == 2

    # Vendor B MUST NOT see or mutate Vendor A's product
    v2_list = tc.get("/api/v1/vendor/products", headers=v2_h).json()
    assert all(p["id"] != prod["id"] for p in v2_list)
    assert tc.patch(f"/api/v1/vendor/products/{prod['id']}", headers=v2_h, json={"name": "Hijacked"}).status_code == 403

    # 4) Vendor A checks quantity & adjusts stock
    inv = tc.get("/api/v1/vendor/inventory", headers=v1_h)
    assert inv.status_code == 200
    assert len(inv.json()) == 2
    var_m_id = prod["variants"][0]["id"]
    adj = tc.post(
        "/api/v1/vendor/inventory/adjust",
        headers=v1_h,
        json={"variant_id": var_m_id, "quantity_delta": 5},
    )
    assert adj.status_code == 200
    assert adj.json()["stock_after"] == 17


def test_admin_sees_all_vendors_products_and_creates_without_sku(vendor_env):
    tc: TestClient = vendor_env["client"]
    adm_h = vendor_env["admin_headers"]

    # Admin creates product without SKU or cost_price
    adm_prod = tc.post(
        "/api/v1/admin/products",
        headers=adm_h,
        json={
            "name": "House Champagne Linen Dress",
            "category_id": vendor_env["category_id"],
            "mrp_paise": 249900,
            "selling_price_paise": 189900,
            "status": "published",
            "variants": [
                {
                    "size": "S",
                    "colour_name": "Champagne Ivory",
                    "colour_hex": "#E8DDCE",
                    "mrp_paise": 249900,
                    "selling_price_paise": 189900,
                    "stock_quantity": 6,
                }
            ],
        },
    )
    assert adm_prod.status_code == 201
    assert adm_prod.json()["sku"].startswith("SHU-")
    assert adm_prod.json()["vendor_name"] == "SHAPE U House Collection"

    # Admin views all vendors + their products & quantities
    v_res = tc.get("/api/v1/admin/vendors", headers=adm_h)
    assert v_res.status_code == 200
    vendors = v_res.json()
    kavya = next((v for v in vendors if v["store_name"] == "Kavya Silk Atelier"), None)
    assert kavya is not None
    assert kavya["email"] == "kavya.boutique@example.com"
    assert kavya["product_count"] == 1
    assert kavya["total_available_units"] == 25  # 17 + 8
    assert kavya["products"][0]["name"] == "Madurai Sungudi Cotton Kurti"

    # Admin pauses & reactivates vendor
    pause = tc.patch(f"/api/v1/admin/vendors/{kavya['user_id']}", headers=adm_h, json={"status": "suspended"})
    assert pause.status_code == 200
    assert pause.json()["status"] == "suspended"

    blocked_login = tc.post(
        "/api/v1/auth/login",
        json={"email": "kavya.boutique@example.com", "password": "Password123!", "require_vendor": True},
    )
    assert blocked_login.status_code == 403

    reactivate = tc.patch(f"/api/v1/admin/vendors/{kavya['user_id']}", headers=adm_h, json={"status": "active"})
    assert reactivate.status_code == 200
    assert reactivate.json()["status"] == "active"

"""
Unit & API tests for the standalone SHAPE U Colour Intelligence FastAPI microservice (ai_service/).
"""
import io
import sys
from pathlib import Path
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

from ai_service.app.main import AI_INTERNAL_API_KEY, app as ai_app

client = TestClient(ai_app)
HEADERS = {"x-ai-key": AI_INTERNAL_API_KEY}


def _solid_garment(rgb):
    img = Image.new("RGB", (240, 320), (250, 247, 240))
    draw = ImageDraw.Draw(img)
    draw.rectangle([50, 60, 190, 280], fill=rgb)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_ai_service_health_and_auth_guard():
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    # Must reject missing internal API key
    unauth = client.post(
        "/personal-palette",
        json={"skin_tone": "Medium", "undertone": "Warm", "contrast_preference": "Balanced"},
    )
    assert unauth.status_code == 401


def test_ai_service_garment_extraction_and_personal_palette():
    # Emerald green garment
    res = client.post(
        "/analyze-garment",
        headers=HEADERS,
        files={"file": ("emerald.png", _solid_garment((27, 107, 79)), "image/png")},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert "Green" in body["dominant_colour_name"] or "Emerald" in body["dominant_colour_name"]
    assert body["confidence_score"] > 0.5
    assert len(body["recommendations"]["skin_tone_guidance"]) == 6
    # Ensure no numerical percentage compatibility or beauty scores are emitted
    assert "compatibility_percentage" not in body["recommendations"]
    assert "beauty_score" not in body["recommendations"]

    pal = client.post(
        "/personal-palette",
        headers=HEADERS,
        json={"skin_tone": "Tan", "undertone": "Olive", "contrast_preference": "Bold"},
    )
    assert pal.status_code == 200
    assert len(pal.json()["complementary_clothing_colours"]) >= 5

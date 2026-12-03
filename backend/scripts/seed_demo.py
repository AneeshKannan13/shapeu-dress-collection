"""
SHAPE U – Demonstration Seed Data Generator.

IMPORTANT:
- Every seeded product is explicitly flagged with `is_demo_data = True` and labelled as
  illustrative demonstration data.
- Does NOT fabricate customer reviews, sales figures, or social engagement metrics.
- Generates editorial garment silhouette studio images on warm ivory studio backdrops and
  executes the REAL SHAPE U Colour Intelligence computer vision pipeline on every product.

Usage:
    python -m scripts.seed_demo
"""
import io
import sys
import uuid
from pathlib import Path
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.models.models import (
    Category,
    Collection,
    Coupon,
    MarketingItem,
    Product,
    ProductImage,
    ProductVariant,
    SizeChart,
)
from app.services.ai_client import process_product_image_ai
from app.services.audit import ensure_default_roles

settings = get_settings()


def _det_id(kind: str, key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"shapeu:{kind}:{key}"))


def _hex_to_rgb(hx: str):
    h = hx.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def _shade(rgb, factor: float):
    return tuple(max(0, min(255, int(c * factor))) for c in rgb)


def generate_editorial_garment_image(
    primary_hex: str,
    accent_hex: str,
    silhouette: str = "maxi",
    view: str = "front",
    out_path: Path = None,
) -> bytes:
    """Create a clean studio editorial garment illustration with subtle fabric fold shading for demo & CV testing."""
    w, h = 720, 960
    bg_rgb = (247, 243, 236) if view == "front" else (242, 236, 227)
    img = Image.new("RGB", (w, h), bg_rgb)
    draw = ImageDraw.Draw(img)

    p_rgb = _hex_to_rgb(primary_hex)
    a_rgb = _hex_to_rgb(accent_hex)
    shadow_rgb = _shade(p_rgb, 0.86)
    highlight_rgb = _shade(p_rgb, 1.07)

    # Subtle studio frame border
    draw.rectangle([24, 24, w - 24, h - 24], outline=(218, 206, 189), width=2)

    # Draw garment silhouette in central region (cleanly separable from ivory backdrop)
    if silhouette == "maxi":
        # Bodice + flared A-line maxi skirt
        draw.polygon([(275, 165), (445, 165), (470, 355), (250, 355)], fill=p_rgb)
        draw.polygon([(250, 355), (470, 355), (565, 845), (155, 845)], fill=p_rgb)
        # Sleeves
        draw.polygon([(275, 165), (205, 305), (250, 330), (285, 235)], fill=shadow_rgb)
        draw.polygon([(445, 165), (515, 305), (470, 330), (435, 235)], fill=shadow_rgb)
        # Neckline cut
        if view == "front":
            draw.polygon([(325, 165), (395, 165), (360, 225)], fill=bg_rgb)
        else:
            draw.pieslice([325, 145, 395, 195], 0, 180, fill=bg_rgb)
        # Drape folds
        for x in (250, 315, 375, 435, 495):
            draw.line([(360 + (x - 360) * 0.45, 365), (x, 840)], fill=shadow_rgb, width=5)
        # Waistline & hem gold/accent border
        draw.rectangle([250, 345, 470, 363], fill=a_rgb)
        draw.polygon([(160, 815), (560, 815), (565, 845), (155, 845)], fill=a_rgb)
    elif silhouette == "kurti":
        # Straight tailored kurta
        draw.polygon([(255, 175), (465, 175), (505, 765), (215, 765)], fill=p_rgb)
        draw.polygon([(255, 175), (175, 390), (225, 415), (272, 265)], fill=shadow_rgb)
        draw.polygon([(465, 175), (545, 390), (495, 415), (448, 265)], fill=shadow_rgb)
        if view == "front":
            draw.polygon([(330, 175), (390, 175), (360, 250)], fill=bg_rgb)
            draw.rectangle([346, 240, 374, 375], fill=a_rgb)
        else:
            draw.pieslice([325, 150, 395, 200], 0, 180, fill=bg_rgb)
        draw.rectangle([215, 735, 505, 765], fill=a_rgb)
        # Fabric pleats
        draw.line([(310, 390), (295, 730)], fill=highlight_rgb, width=4)
        draw.line([(410, 390), (425, 730)], fill=shadow_rgb, width=4)
    elif silhouette == "twopiece":
        # Peplum / cropped top + wide palazzo trousers
        draw.polygon([(265, 165), (455, 165), (485, 420), (235, 420)], fill=p_rgb)
        draw.polygon([(265, 165), (195, 320), (245, 340), (275, 235)], fill=shadow_rgb)
        draw.polygon([(455, 165), (525, 320), (475, 340), (445, 235)], fill=shadow_rgb)
        # Palazzo legs
        draw.polygon([(255, 445), (355, 445), (345, 855), (205, 855)], fill=p_rgb)
        draw.polygon([(365, 445), (465, 445), (515, 855), (375, 855)], fill=p_rgb)
        draw.rectangle([255, 435, 465, 456], fill=a_rgb)
        if view == "front":
            draw.pieslice([322, 138, 398, 205], 0, 180, fill=bg_rgb)
    else:  # threepiece (kurta + trouser + draped dupatta)
        draw.polygon([(260, 170), (460, 170), (495, 670), (225, 670)], fill=p_rgb)
        draw.polygon([(260, 170), (185, 375), (230, 395), (275, 255)], fill=shadow_rgb)
        draw.polygon([(460, 170), (535, 375), (490, 395), (445, 255)], fill=shadow_rgb)
        # Trousers peeking below kurta
        draw.rectangle([275, 670, 345, 850], fill=shadow_rgb)
        draw.rectangle([375, 670, 445, 850], fill=shadow_rgb)
        # Draped dupatta scarf across shoulder
        draw.polygon([(245, 170), (310, 170), (535, 620), (470, 650)], fill=a_rgb)
        if view == "front":
            draw.polygon([(332, 170), (388, 170), (360, 232)], fill=bg_rgb)

    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=90)
    raw = buf.getvalue()
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(raw)
    return raw


def seed_demo():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_default_roles(db)

        media_root = Path(settings.LOCAL_STORAGE_PATH).resolve() / "demo"
        media_root.mkdir(parents=True, exist_ok=True)
        media_base = settings.PUBLIC_STORAGE_BASE_URL.rstrip("/")

        # 1. Size Chart
        chart = db.query(SizeChart).filter(SizeChart.name == "SHAPE U Standard Women's Chart").first()
        if not chart:
            chart = SizeChart(
                id=_det_id("size_chart", "standard"),
                name="SHAPE U Standard Women's Chart",
                unit="inches",
                columns=["Size", "Bust", "Waist", "Hip", "Length"],
                rows=[
                    ["XS", "34", "28", "37", "46"],
                    ["S", "36", "30", "39", "46"],
                    ["M", "38", "32", "41", "47"],
                    ["L", "40", "34", "43", "47"],
                    ["XL", "42", "36", "45", "48"],
                    ["XXL", "44", "38", "47", "48"],
                ],
                notes="Garment measurements in inches. Allow +/- 0.5 inch tailoring tolerance.",
            )
            db.add(chart)
            db.flush()

        # 2. Categories
        category_specs = [
            ("Maxi Dresses", "மேக்ஸி உடைகள்", "maxi-dresses", "Flowing editorial floor-length silhouettes.", "#C69B98", "#B89B5E", "maxi"),
            ("Tops", "டாப்ஸ்", "tops", "Tailored everyday and occasion tops.", "#FAF7F0", "#B89B5E", "kurti"),
            ("Kurtis", "குர்த்திகள்", "kurtis", "Refined modern and traditional kurtis.", "#C5B4D6", "#D6C5AE", "kurti"),
            ("Two-Piece Sets", "இரண்டு துண்டு தொகுப்புகள்", "two-piece-sets", "Coordinated contemporary co-ords and kurta sets.", "#1B6B4F", "#B89B5E", "twopiece"),
            ("Three-Piece Sets", "மூன்று துண்டு தொகுப்புகள்", "three-piece-sets", "Complete kurta, bottom, and dupatta ensembles.", "#561D2A", "#B89B5E", "threepiece"),
            ("Casual Wear", "சாதாரண உடைகள்", "casual-wear", "Breathable fabrics for effortless daily dressing.", "#98A990", "#E8DDCE", "kurti"),
            ("Festive Collections", "பண்டிகை தொகுப்புகள்", "festive-collections", "Celebration-ready silhouettes with subtle zari detailing.", "#B85D43", "#B89B5E", "threepiece"),
        ]
        categories = {}
        for idx, (name, name_ta, slug, desc, c1, c2, sil) in enumerate(category_specs):
            cat = db.query(Category).filter(Category.slug == slug).first()
            img_file = media_root / f"cat-{slug}.webp"
            if not img_file.exists():
                generate_editorial_garment_image(c1, c2, silhouette=sil, view="front", out_path=img_file)
            img_url = f"{media_base}/demo/cat-{slug}.webp"
            if not cat:
                cat = Category(
                    id=_det_id("category", slug),
                    name=name,
                    name_ta=name_ta,
                    slug=slug,
                    description=desc,
                    image_url=img_url,
                    display_order=idx,
                    is_active=True,
                    show_on_homepage=True,
                )
                db.add(cat)
                db.flush()
            categories[slug] = cat

        # 3. Featured Collections
        collection_specs = [
            ("Monsoon Atelier Edit", "மழைக்கால சிறப்பு தொகுப்பு", "monsoon-atelier-edit", "seasonal", "Airy silhouettes in misty pastels and grounded jewel tones.", "#C5B4D6", "#B89B5E", "maxi"),
            ("Festive Radiance", "பண்டிகை ஒளி", "festive-radiance", "festive", "Regal three-piece ensembles with champagne gold borders.", "#561D2A", "#B89B5E", "threepiece"),
            ("Everyday Ivory & Earth", "தினசரி நேர்த்தி", "everyday-ivory-earth", "featured", "Breathable cotton and linen blends crafted for Indian climates.", "#B85D43", "#E8DDCE", "twopiece"),
        ]
        collections = {}
        for idx, (name, name_ta, slug, ctype, desc, c1, c2, sil) in enumerate(collection_specs):
            col = db.query(Collection).filter(Collection.slug == slug).first()
            img_file = media_root / f"col-{slug}.webp"
            if not img_file.exists():
                generate_editorial_garment_image(c1, c2, silhouette=sil, view="front", out_path=img_file)
            img_url = f"{media_base}/demo/col-{slug}.webp"
            if not col:
                col = Collection(
                    id=_det_id("collection", slug),
                    name=name,
                    name_ta=name_ta,
                    slug=slug,
                    collection_type=ctype,
                    description=desc,
                    banner_image_url=img_url,
                    is_featured=True,
                    is_active=True,
                    display_order=idx,
                )
                db.add(col)
                db.flush()
            collections[slug] = col

        # 4. Announcements & Editorial Hero / Instagram (curated, zero fabricated engagement)
        if db.query(MarketingItem).count() == 0:
            db.add_all(
                [
                    MarketingItem(
                        item_type="announcement",
                        title="Complimentary pan-India delivery on orders above ₹1,999 — Configurable in Admin",
                        title_ta="₹1,999-க்கு மேல் ஆர்டர்களுக்கு இலவச விநியோகம்",
                        link_url="/shop",
                        display_order=0,
                        is_active=True,
                    ),
                    MarketingItem(
                        item_type="announcement",
                        title="Discover shades tailored to your undertone in the SHAPE U AI Colour Studio",
                        title_ta="SHAPE U AI நிற ஸ்டுடியோவில் உங்கள் சரும நிறத்திற்கு ஏற்ற உடைகளை கண்டறியுங்கள்",
                        link_url="/colour-studio",
                        display_order=1,
                        is_active=True,
                    ),
                ]
            )
            for idx, (label, c1, c2, sil) in enumerate(
                [
                    ("Soft Lavender Kurta Edit", "#C5B4D6", "#D6C5AE", "threepiece"),
                    ("Dusty Rose Pleated Maxi", "#C69B98", "#B89B5E", "maxi"),
                    ("Emerald Co-ord Silhouette", "#1B6B4F", "#B89B5E", "twopiece"),
                    ("Burgundy Festive Drape", "#561D2A", "#B89B5E", "threepiece"),
                ]
            ):
                f_path = media_root / f"ig-{idx}.webp"
                generate_editorial_garment_image(c1, c2, silhouette=sil, view="front", out_path=f_path)
                db.add(
                    MarketingItem(
                        item_type="instagram",
                        title=label,
                        image_url=f"{media_base}/demo/ig-{idx}.webp",
                        link_url="https://www.instagram.com/the_shapeu/",
                        display_order=idx,
                        is_active=True,
                    )
                )

        # 5. Demonstration Coupon
        if not db.query(Coupon).filter(Coupon.code == "SHAPEU10").first():
            db.add(
                Coupon(
                    code="SHAPEU10",
                    description="Demo welcome offer: 10% off orders above ₹999 (max ₹300)",
                    discount_type="percentage",
                    discount_value=10,
                    max_discount_paise=30000,
                    min_purchase_paise=99900,
                    usage_limit=500,
                    is_active=True,
                )
            )

        # 6. Demonstration Products (illustrative data clearly marked with is_demo_data=True)
        demo_products = [
            {
                "name": "Lavender Kurta Set",
                "name_ta": "லாவெண்டர் குர்த்தா தொகுப்பு",
                "slug": "lavender-kurta-set",
                "sku": "SHU-KS-LAV-001",
                "category": "three-piece-sets",
                "collection": "monsoon-atelier-edit",
                "short_description": "Illustrative demo product: Breathable cotton-silk soft lavender kurta paired with straight trousers and sheer dupatta.",
                "detailed_description": "Crafted with delicate tonal stitching and a fluid fall, this illustrative demonstration three-piece set highlights variant-specific sizing, pricing, and SHAPE U Colour Intelligence analysis.",
                "fabric": "Cotton Silk",
                "pattern": "Solid with Zari Border",
                "fit": "Regular Tailored",
                "sleeve_type": "Three-Quarter Sleeve",
                "neck_type": "V-Neck",
                "occasion": "Festive, Daytime, Office",
                "wash_care": "Gentle cold hand wash separately. Dry in shade.",
                "mrp_paise": 129900,
                "selling_price_paise": 89900,
                "cost_price_paise": 52000,
                "silhouette": "threepiece",
                "primary_hex": "#C5B4D6",
                "accent_hex": "#B89B5E",
                "variants": [
                    ("SHU-KS-LAV-M", "M", "Soft Lavender", "#C5B4D6", 129900, 89900, 14),
                    ("SHU-KS-LAV-L", "L", "Soft Lavender", "#C5B4D6", 129900, 89900, 10),
                    ("SHU-KS-LAV-XL", "XL", "Soft Lavender", "#C5B4D6", 134900, 94900, 8),
                    ("SHU-KS-LAV-XXL", "XXL", "Soft Lavender", "#C5B4D6", 139900, 99900, 5),
                    ("SHU-KS-PNK-M", "M", "Dusty Rose", "#C69B98", 129900, 89900, 11),
                ],
            },
            {
                "name": "Dusty Rose Editorial Maxi Dress",
                "name_ta": "டஸ்டி ரோஸ் மேக்ஸி உடை",
                "slug": "dusty-rose-editorial-maxi-dress",
                "sku": "SHU-MX-ROS-002",
                "category": "maxi-dresses",
                "collection": "monsoon-atelier-edit",
                "short_description": "Illustrative demo product: Floor-sweeping pleated georgette maxi in signature dusty rose with champagne waist accent.",
                "detailed_description": "Designed for graceful movement, featuring soft knife pleats, an understated V-neckline, and breathable crepe lining.",
                "fabric": "Georgette",
                "pattern": "Pleated Solid",
                "fit": "Flared A-Line",
                "sleeve_type": "Flutter Sleeve",
                "neck_type": "V-Neck",
                "occasion": "Evening, Brunch, Celebration",
                "wash_care": "Dry clean recommended or mild cold wash.",
                "mrp_paise": 219900,
                "selling_price_paise": 169900,
                "cost_price_paise": 94000,
                "silhouette": "maxi",
                "primary_hex": "#C69B98",
                "accent_hex": "#B89B5E",
                "variants": [
                    ("SHU-MX-ROS-S", "S", "Dusty Rose", "#C69B98", 219900, 169900, 9),
                    ("SHU-MX-ROS-M", "M", "Dusty Rose", "#C69B98", 219900, 169900, 12),
                    ("SHU-MX-ROS-L", "L", "Dusty Rose", "#C69B98", 229900, 174900, 6),
                    ("SHU-MX-ROS-XL", "XL", "Dusty Rose", "#C69B98", 239900, 179900, 4),
                ],
            },
            {
                "name": "Emerald Tailored Two-Piece Co-ord",
                "name_ta": "மரகத பச்சை இரண்டு துண்டு தொகுப்பு",
                "slug": "emerald-tailored-two-piece-coord",
                "sku": "SHU-TP-EMR-003",
                "category": "two-piece-sets",
                "collection": "festive-radiance",
                "short_description": "Illustrative demo product: Structured jewel-toned emerald tunic paired with wide-leg fluid palazzos.",
                "detailed_description": "A poised silhouette balancing contemporary tailoring with festive richness, accented with fine antique gold piping.",
                "fabric": "Chanderi Blend",
                "pattern": "Solid",
                "fit": "Relaxed Tailored",
                "sleeve_type": "Three-Quarter Sleeve",
                "neck_type": "Round Neck",
                "occasion": "Festive, Dinner, Reception",
                "wash_care": "Dry clean only.",
                "mrp_paise": 249900,
                "selling_price_paise": 194900,
                "cost_price_paise": 110000,
                "silhouette": "twopiece",
                "primary_hex": "#1B6B4F",
                "accent_hex": "#B89B5E",
                "variants": [
                    ("SHU-TP-EMR-S", "S", "Emerald Green", "#1B6B4F", 249900, 194900, 7),
                    ("SHU-TP-EMR-M", "M", "Emerald Green", "#1B6B4F", 249900, 194900, 10),
                    ("SHU-TP-EMR-L", "L", "Emerald Green", "#1B6B4F", 259900, 199900, 5),
                ],
            },
            {
                "name": "Terracotta Linen Straight Kurti",
                "name_ta": "டெரகோட்டா லினன் குர்த்தி",
                "slug": "terracotta-linen-straight-kurti",
                "sku": "SHU-KT-TER-004",
                "category": "kurtis",
                "collection": "everyday-ivory-earth",
                "short_description": "Illustrative demo product: Earthy terracotta breathable cotton-linen kurti for effortless daily wear.",
                "detailed_description": "Softly textured handloom-inspired weave with subtle warm beige placket detailing.",
                "fabric": "Cotton Linen",
                "pattern": "Textured Solid",
                "fit": "Straight Fit",
                "sleeve_type": "Three-Quarter Sleeve",
                "neck_type": "Mandarin Collar",
                "occasion": "Casual, Office, Daytime",
                "wash_care": "Machine wash cold gentle cycle.",
                "mrp_paise": 119900,
                "selling_price_paise": 84900,
                "cost_price_paise": 46000,
                "silhouette": "kurti",
                "primary_hex": "#B85D43",
                "accent_hex": "#E8DDCE",
                "variants": [
                    ("SHU-KT-TER-S", "S", "Terracotta", "#B85D43", 119900, 84900, 15),
                    ("SHU-KT-TER-M", "M", "Terracotta", "#B85D43", 119900, 84900, 18),
                    ("SHU-KT-TER-L", "L", "Terracotta", "#B85D43", 119900, 84900, 9),
                    ("SHU-KT-TER-XL", "XL", "Terracotta", "#B85D43", 124900, 89900, 6),
                ],
            },
            {
                "name": "Burgundy Zari Festive Three-Piece Set",
                "name_ta": "பர்கண்டி பண்டிகை மூன்று துண்டு தொகுப்பு",
                "slug": "burgundy-zari-festive-three-piece-set",
                "sku": "SHU-FP-BUR-005",
                "category": "festive-collections",
                "collection": "festive-radiance",
                "short_description": "Illustrative demo product: Deep burgundy silk-blend festive kurta set with champagne gold dupatta.",
                "detailed_description": "Curated for celebrations and evening gatherings, blending jewel-depth burgundy with refined metallic drape.",
                "fabric": "Silk Blend",
                "pattern": "Woven Zari",
                "fit": "Regular Fit",
                "sleeve_type": "Full Sleeve",
                "neck_type": "Sweetheart Neck",
                "occasion": "Festive, Wedding Guest, Evening",
                "wash_care": "Dry clean only.",
                "mrp_paise": 329900,
                "selling_price_paise": 259900,
                "cost_price_paise": 148000,
                "silhouette": "threepiece",
                "primary_hex": "#561D2A",
                "accent_hex": "#B89B5E",
                "variants": [
                    ("SHU-FP-BUR-M", "M", "Burgundy", "#561D2A", 329900, 259900, 8),
                    ("SHU-FP-BUR-L", "L", "Burgundy", "#561D2A", 329900, 259900, 6),
                    ("SHU-FP-BUR-XL", "XL", "Burgundy", "#561D2A", 339900, 269900, 3),
                ],
            },
            {
                "name": "Midnight Navy Draped Maxi Dress",
                "name_ta": "மிட்நைட் நேவி மேக்ஸி உடை",
                "slug": "midnight-navy-draped-maxi-dress",
                "sku": "SHU-MX-NVY-006",
                "category": "maxi-dresses",
                "collection": "festive-radiance",
                "short_description": "Illustrative demo product: Timeless midnight navy evening maxi with subtle champagne gold hem accent.",
                "detailed_description": "Effortlessly polished silhouette crafted in fluid crepe that transitions seamlessly from evening dinners to receptions.",
                "fabric": "Crepe",
                "pattern": "Solid",
                "fit": "A-Line",
                "sleeve_type": "Elbow Sleeve",
                "neck_type": "Boat Neck",
                "occasion": "Evening, Formal, Dinner",
                "wash_care": "Gentle hand wash cold.",
                "mrp_paise": 229900,
                "selling_price_paise": 179900,
                "cost_price_paise": 99000,
                "silhouette": "maxi",
                "primary_hex": "#1B2541",
                "accent_hex": "#B89B5E",
                "variants": [
                    ("SHU-MX-NVY-S", "S", "Midnight Navy", "#1B2541", 229900, 179900, 10),
                    ("SHU-MX-NVY-M", "M", "Midnight Navy", "#1B2541", 229900, 179900, 12),
                    ("SHU-MX-NVY-L", "L", "Midnight Navy", "#1B2541", 229900, 179900, 7),
                ],
            },
            {
                "name": "Sage Cotton Casual Tunic Top",
                "name_ta": "சேஜ் பருத்தி டாப்",
                "slug": "sage-cotton-casual-tunic-top",
                "sku": "SHU-TP-SAG-007",
                "category": "tops",
                "collection": "everyday-ivory-earth",
                "short_description": "Illustrative demo product: Soft sage green pure cotton tunic top designed for airy daytime styling.",
                "detailed_description": "Clean minimal seams with relaxed drape, ideal for pairing with ivory trousers or tailored denim.",
                "fabric": "Pure Cotton",
                "pattern": "Solid",
                "fit": "Relaxed Fit",
                "sleeve_type": "Short Sleeve",
                "neck_type": "Round Neck",
                "occasion": "Casual, Workwear, Travel",
                "wash_care": "Machine wash cold.",
                "mrp_paise": 99900,
                "selling_price_paise": 69900,
                "cost_price_paise": 38000,
                "silhouette": "kurti",
                "primary_hex": "#98A990",
                "accent_hex": "#FAF7F0",
                "variants": [
                    ("SHU-TP-SAG-XS", "XS", "Sage Green", "#98A990", 99900, 69900, 9),
                    ("SHU-TP-SAG-S", "S", "Sage Green", "#98A990", 99900, 69900, 14),
                    ("SHU-TP-SAG-M", "M", "Sage Green", "#98A990", 99900, 69900, 16),
                    ("SHU-TP-SAG-L", "L", "Sage Green", "#98A990", 99900, 69900, 10),
                ],
            },
            {
                "name": "Mustard Haldi Festive Co-ord Set",
                "name_ta": "கடுகு மஞ்சள் பண்டிகை தொகுப்பு",
                "slug": "mustard-haldi-festive-coord-set",
                "sku": "SHU-TP-MST-008",
                "category": "casual-wear",
                "collection": "festive-radiance",
                "short_description": "Illustrative demo product: Luminous mustard yellow two-piece set with warm gold border detail.",
                "detailed_description": "Sunlit festive hue balanced with understated tailoring for daytime ceremonies and celebrations.",
                "fabric": "Rayon Slub",
                "pattern": "Solid",
                "fit": "Regular Fit",
                "sleeve_type": "Three-Quarter Sleeve",
                "neck_type": "V-Neck",
                "occasion": "Festive, Daytime, Haldi",
                "wash_care": "Gentle cold wash.",
                "mrp_paise": 189900,
                "selling_price_paise": 144900,
                "cost_price_paise": 79000,
                "silhouette": "twopiece",
                "primary_hex": "#C99A2E",
                "accent_hex": "#FAF7F0",
                "variants": [
                    ("SHU-TP-MST-S", "S", "Mustard Yellow", "#C99A2E", 189900, 144900, 8),
                    ("SHU-TP-MST-M", "M", "Mustard Yellow", "#C99A2E", 189900, 144900, 11),
                    ("SHU-TP-MST-L", "L", "Mustard Yellow", "#C99A2E", 194900, 149900, 6),
                ],
            },
        ]

        created_count = 0
        for spec in demo_products:
            if db.query(Product).filter(Product.slug == spec["slug"]).first():
                continue

            cat_slug = spec["category"]
            fashn_cat = (
                "one-pieces"
                if cat_slug in ("maxi-dresses", "three-piece-sets", "festive-collections")
                else "tops"
                if cat_slug in ("kurtis", "tops", "casual-wear")
                else "auto"
            )
            is_layered = cat_slug in ("three-piece-sets", "festive-collections")

            prod = Product(
                id=_det_id("product", spec["sku"]),
                name=spec["name"],
                name_ta=spec["name_ta"],
                slug=spec["slug"],
                sku=spec["sku"],
                brand="SHAPE U",
                category_id=categories[spec["category"]].id,
                collection_id=collections[spec["collection"]].id,
                size_chart_id=chart.id,
                short_description=spec["short_description"],
                detailed_description=spec["detailed_description"],
                fabric=spec["fabric"],
                pattern=spec["pattern"],
                fit=spec["fit"],
                sleeve_type=spec["sleeve_type"],
                neck_type=spec["neck_type"],
                occasion=spec["occasion"],
                wash_care=spec["wash_care"],
                mrp_paise=spec["mrp_paise"],
                selling_price_paise=spec["selling_price_paise"],
                cost_price_paise=spec["cost_price_paise"],
                is_featured=True,
                is_new_arrival=True,
                ai_recommendations_enabled=True,
                virtual_tryon_enabled=True,
                tryon_approved=not is_layered,
                fashn_category=fashn_cat,
                garment_photo_type="flat-lay",
                status="published",
                is_demo_data=True,
                seo_title=f"{spec['name']} | SHAPE U – Dress Collection",
                seo_description=spec["short_description"][:155],
            )
            db.add(prod)
            db.flush()

            for v_sku, v_size, v_col, v_hex, v_mrp, v_sell, v_stock in spec["variants"]:
                db.add(
                    ProductVariant(
                        id=_det_id("variant", v_sku),
                        product_id=prod.id,
                        sku=v_sku,
                        size=v_size,
                        colour_name=v_col,
                        colour_hex=v_hex,
                        mrp_paise=v_mrp,
                        selling_price_paise=v_sell,
                        cost_price_paise=spec["cost_price_paise"],
                        stock_quantity=v_stock,
                        low_stock_threshold=5,
                        is_available=True,
                    )
                )

            front_path = media_root / f"{spec['slug']}-front.webp"
            back_path = media_root / f"{spec['slug']}-back.webp"
            front_bytes = generate_editorial_garment_image(
                spec["primary_hex"], spec["accent_hex"], silhouette=spec["silhouette"], view="front", out_path=front_path
            )
            generate_editorial_garment_image(
                spec["primary_hex"], spec["accent_hex"], silhouette=spec["silhouette"], view="back", out_path=back_path
            )

            front_url = f"{media_base}/demo/{spec['slug']}-front.webp"
            back_url = f"{media_base}/demo/{spec['slug']}-back.webp"

            db.add(
                ProductImage(
                    id=_det_id("image", f"{spec['slug']}-front"),
                    product_id=prod.id,
                    url=front_url,
                    storage_key=f"demo/{spec['slug']}-front.webp",
                    alt_text=f"{spec['name']} - Front View",
                    view_type="front",
                    display_order=0,
                    is_primary=True,
                    width=720,
                    height=960,
                )
            )
            db.add(
                ProductImage(
                    id=_det_id("image", f"{spec['slug']}-back"),
                    product_id=prod.id,
                    url=back_url,
                    storage_key=f"demo/{spec['slug']}-back.webp",
                    alt_text=f"{spec['name']} - Back View",
                    view_type="back",
                    display_order=1,
                    is_primary=False,
                    width=720,
                    height=960,
                )
            )
            db.commit()

            # Run REAL OpenCV + K-Means + CIEDE2000 colour extraction on front image
            process_product_image_ai(db, prod, front_bytes, front_url)
            created_count += 1

        print(f"Seed complete. Created {created_count} clearly-marked demonstration products with real AI colour analyses.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_demo()

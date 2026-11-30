"""
SHAPE U Colour Intelligence — Perceptual Colour Science & Explainable Harmony Engine.

Implements:
- sRGB <-> CIELAB (D65 illuminant) and HSV conversions
- Exact CIEDE2000 perceptual colour distance (Sharma et al., 2005)
- Curated fashion textile colour dictionary (60+ shades)
- 10-point Monk Skin Tone (MST) reference scale mapped to 6 user-selectable skin depth tiers
- Inclusive, non-judgmental styling guidance (no beauty scores, no rankings, no percentages)
"""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple


# 10-point Monk Skin Tone Scale (approximate sRGB hex references)
MONK_SKIN_TONES: Dict[int, Dict[str, Any]] = {
    1: {"hex": "#F6EDE4", "category": "Fair"},
    2: {"hex": "#F3E7DB", "category": "Fair"},
    3: {"hex": "#F7EAD0", "category": "Light"},
    4: {"hex": "#EADABA", "category": "Light"},
    5: {"hex": "#D7BD96", "category": "Medium"},
    6: {"hex": "#A07E56", "category": "Tan"},
    7: {"hex": "#825C43", "category": "Tan"},
    8: {"hex": "#604134", "category": "Deep"},
    9: {"hex": "#3A312A", "category": "Very Deep"},
    10: {"hex": "#292420", "category": "Very Deep"},
}

SKIN_TONE_CATEGORIES = ["Fair", "Light", "Medium", "Tan", "Deep", "Very Deep"]
SKIN_TONE_TO_DEFAULT_MST = {
    "Fair": 2,
    "Light": 3,
    "Medium": 5,
    "Tan": 6,
    "Deep": 8,
    "Very Deep": 9,
}
UNDERTONES = ["Warm", "Cool", "Neutral", "Olive", "Unsure"]

# Curated fashion textile shades for accurate CIEDE2000 colour naming
FASHION_COLOURS: List[Tuple[str, str, str]] = [
    # (Display Name, Hex, Family)
    ("Ivory", "#FAF7F0", "Neutral"),
    ("Cream", "#F2E8D5", "Neutral"),
    ("Warm Beige", "#E8DDCE", "Neutral"),
    ("Sand", "#D6C5AE", "Neutral"),
    ("Champagne Gold", "#B89B5E", "Metallic"),
    ("Antique Gold", "#9E7F40", "Metallic"),
    ("Taupe", "#8E7F73", "Neutral"),
    ("Espresso Brown", "#4A362B", "Neutral"),
    ("Chocolate Brown", "#5C3A28", "Neutral"),
    ("Charcoal", "#363638", "Neutral"),
    ("Jet Black", "#141414", "Neutral"),
    ("Pure White", "#FFFFFF", "Neutral"),
    ("Pearl Grey", "#D8D6D2", "Neutral"),
    ("Slate Grey", "#6F7378", "Neutral"),
    ("Soft Lavender", "#C5B4D6", "Purple"),
    ("Lilac", "#B79FD1", "Purple"),
    ("Wisteria", "#9C84BA", "Purple"),
    ("Plum", "#673A5C", "Purple"),
    ("Royal Purple", "#542C6E", "Purple"),
    ("Mauve", "#A67C8E", "Pink"),
    ("Dusty Rose", "#C69B98", "Pink"),
    ("Blush Pink", "#EBC7C5", "Pink"),
    ("Rose Pink", "#D47A8A", "Pink"),
    ("Rani Pink", "#C72C6C", "Pink"),
    ("Fuchsia", "#B8296B", "Pink"),
    ("Coral", "#E07462", "Coral"),
    ("Peach", "#F0B69C", "Peach"),
    ("Terracotta", "#B85D43", "Earth"),
    ("Rust", "#9B4229", "Earth"),
    ("Crimson Red", "#9E1F2E", "Red"),
    ("Ruby Red", "#8A192A", "Red"),
    ("Maroon", "#631B26", "Red"),
    ("Burgundy", "#561D2A", "Red"),
    ("Wine", "#4E1B2B", "Red"),
    ("Mustard Yellow", "#C99A2E", "Yellow"),
    ("Haldi Yellow", "#E0B43B", "Yellow"),
    ("Butter Yellow", "#F2DC8F", "Yellow"),
    ("Saffron", "#D97F28", "Orange"),
    ("Burnt Orange", "#C2592B", "Orange"),
    ("Mint Green", "#B4D9C5", "Green"),
    ("Sage Green", "#98A990", "Green"),
    ("Pistachio", "#B8C796", "Green"),
    ("Olive Green", "#6B7242", "Green"),
    ("Mehendi Green", "#5C6834", "Green"),
    ("Bottle Green", "#1F4F3C", "Green"),
    ("Emerald Green", "#1B6B4F", "Green"),
    ("Forest Green", "#254636", "Green"),
    ("Peacock Teal", "#1C6B72", "Teal"),
    ("Teal Blue", "#235F6B", "Teal"),
    ("Turquoise", "#3CA3AD", "Teal"),
    ("Powder Blue", "#B5CBE0", "Blue"),
    ("Sky Blue", "#85B2D9", "Blue"),
    ("Dusty Blue", "#6C88A3", "Blue"),
    ("Steel Blue", "#4C6B8A", "Blue"),
    ("Cobalt Blue", "#244999", "Blue"),
    ("Royal Blue", "#1E3A8A", "Blue"),
    ("Indigo", "#2D3669", "Blue"),
    ("Midnight Navy", "#1B2541", "Blue"),
    ("Copper", "#A96543", "Earth"),
    ("Caramel", "#B57B4C", "Earth"),
]


def hex_to_rgb(hex_colour: str) -> Tuple[int, int, int]:
    h = hex_colour.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def rgb_to_hex(rgb: Tuple[int, int, int]) -> str:
    r, g, b = [max(0, min(255, int(round(c)))) for c in rgb]
    return f"#{r:02X}{g:02X}{b:02X}"


def rgb_to_hsv(rgb: Tuple[int, int, int]) -> Dict[str, float]:
    r, g, b = rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0
    mx, mn = max(r, g, b), min(r, g, b)
    df = mx - mn
    if df == 0:
        h = 0.0
    elif mx == r:
        h = (60 * ((g - b) / df) + 360) % 360
    elif mx == g:
        h = (60 * ((b - r) / df) + 120) % 360
    else:
        h = (60 * ((r - g) / df) + 240) % 360
    s = 0.0 if mx == 0 else (df / mx) * 100.0
    v = mx * 100.0
    return {"h": round(h, 2), "s": round(s, 2), "v": round(v, 2)}


def rgb_to_lab(rgb: Tuple[int, int, int]) -> Dict[str, float]:
    """Convert sRGB (0-255) to CIE L*a*b* (D65 / 2 deg)."""
    def _lin(c: float) -> float:
        c = c / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = _lin(rgb[0]), _lin(rgb[1]), _lin(rgb[2])
    x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047
    y = (r * 0.2126729 + g * 0.7151522 + b * 0.0721750) / 1.00000
    z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883

    def _f(t: float) -> float:
        return t ** (1 / 3) if t > 0.008856 else (7.787 * t) + (16 / 116)

    fx, fy, fz = _f(x), _f(y), _f(z)
    L = (116 * fy) - 16
    a = 500 * (fx - fy)
    b_val = 200 * (fy - fz)
    return {"L": round(L, 2), "a": round(a, 2), "b": round(b_val, 2)}


def ciede2000(lab1: Dict[str, float], lab2: Dict[str, float]) -> float:
    """Exact CIEDE2000 perceptual colour difference (Delta E 2000)."""
    L1, a1, b1 = lab1["L"], lab1["a"], lab1["b"]
    L2, a2, b2 = lab2["L"], lab2["a"], lab2["b"]

    C1 = math.sqrt(a1 * a1 + b1 * b1)
    C2 = math.sqrt(a2 * a2 + b2 * b2)
    C_bar = (C1 + C2) / 2.0
    C_bar7 = C_bar ** 7
    G = 0.5 * (1.0 - math.sqrt(C_bar7 / (C_bar7 + 25.0 ** 7)))

    a1_prime = (1.0 + G) * a1
    a2_prime = (1.0 + G) * a2
    C1_prime = math.sqrt(a1_prime * a1_prime + b1 * b1)
    C2_prime = math.sqrt(a2_prime * a2_prime + b2 * b2)

    def _h_prime(b_v: float, a_p: float) -> float:
        if b_v == 0 and a_p == 0:
            return 0.0
        angle = math.degrees(math.atan2(b_v, a_p))
        return angle + 360.0 if angle < 0 else angle

    h1_prime = _h_prime(b1, a1_prime)
    h2_prime = _h_prime(b2, a2_prime)

    dL_prime = L2 - L1
    dC_prime = C2_prime - C1_prime

    if C1_prime * C2_prime == 0:
        dh_prime = 0.0
    else:
        diff = h2_prime - h1_prime
        if abs(diff) <= 180.0:
            dh_prime = diff
        elif diff > 180.0:
            dh_prime = diff - 360.0
        else:
            dh_prime = diff + 360.0

    dH_prime = 2.0 * math.sqrt(C1_prime * C2_prime) * math.sin(math.radians(dh_prime / 2.0))

    L_bar_prime = (L1 + L2) / 2.0
    C_bar_prime = (C1_prime + C2_prime) / 2.0

    if C1_prime * C2_prime == 0:
        h_bar_prime = h1_prime + h2_prime
    else:
        if abs(h1_prime - h2_prime) <= 180.0:
            h_bar_prime = (h1_prime + h2_prime) / 2.0
        elif (h1_prime + h2_prime) < 360.0:
            h_bar_prime = (h1_prime + h2_prime + 360.0) / 2.0
        else:
            h_bar_prime = (h1_prime + h2_prime - 360.0) / 2.0

    T = (
        1.0
        - 0.17 * math.cos(math.radians(h_bar_prime - 30.0))
        + 0.24 * math.cos(math.radians(2.0 * h_bar_prime))
        + 0.32 * math.cos(math.radians(3.0 * h_bar_prime + 6.0))
        - 0.20 * math.cos(math.radians(4.0 * h_bar_prime - 63.0))
    )

    d_theta = 30.0 * math.exp(-(((h_bar_prime - 275.0) / 25.0) ** 2))
    C_bar_prime7 = C_bar_prime ** 7
    R_C = 2.0 * math.sqrt(C_bar_prime7 / (C_bar_prime7 + 25.0 ** 7))
    L_minus_50_sq = (L_bar_prime - 50.0) ** 2
    S_L = 1.0 + (0.015 * L_minus_50_sq) / math.sqrt(20.0 + L_minus_50_sq)
    S_C = 1.0 + 0.045 * C_bar_prime
    S_H = 1.0 + 0.015 * C_bar_prime * T
    R_T = -math.sin(math.radians(2.0 * d_theta)) * R_C

    term_L = dL_prime / S_L
    term_C = dC_prime / S_C
    term_H = dH_prime / S_H

    return math.sqrt(term_L ** 2 + term_C ** 2 + term_H ** 2 + R_T * term_C * term_H)


_PRECOMPUTED_FASHION_LAB = [
    (name, hex_code, family, rgb_to_lab(hex_to_rgb(hex_code)))
    for name, hex_code, family in FASHION_COLOURS
]


def nearest_fashion_colour(lab: Dict[str, float]) -> Tuple[str, str, float]:
    """Return (closest fashion colour name, colour family, deltaE2000)."""
    best_name, best_family, best_de = "Neutral", "Neutral", 999.0
    for name, _hx, family, ref_lab in _PRECOMPUTED_FASHION_LAB:
        de = ciede2000(lab, ref_lab)
        if de < best_de:
            best_name, best_family, best_de = name, family, de
    return best_name, best_family, round(best_de, 2)


def classify_colour_temperature(lab: Dict[str, float], hsv: Dict[str, float]) -> str:
    """Determine warm, cool, or neutral temperature from CIELAB (a*, b*) and chroma."""
    chroma = math.sqrt(lab["a"] ** 2 + lab["b"] ** 2)
    if chroma < 10.0 or hsv["s"] < 14.0:
        return "neutral"
    # Positive b* leans yellow/warm, negative b* leans blue/cool; red-orange hues warm, blue-violet-cyan cool
    h = hsv["h"]
    if (0 <= h <= 68) or (335 <= h <= 360) or (lab["b"] > 12 and lab["a"] > -8):
        return "warm"
    if (165 <= h <= 310) or (lab["b"] < -6):
        return "cool"
    return "neutral"


def build_product_colour_recommendations(
    dominant_name: str,
    dominant_hex: str,
    dominant_lab: Dict[str, float],
    dominant_hsv: Dict[str, float],
    temperature: str,
    secondary_names: List[str],
) -> Dict[str, Any]:
    """
    Explainable colour harmony engine for a garment.
    Provides inclusive styling guidance across all 6 skin depths and 5 undertones
    without ever assigning beauty scores or declaring any skin tone unsuitable.
    """
    L = dominant_lab["L"]
    chroma = math.sqrt(dominant_lab["a"] ** 2 + dominant_lab["b"] ** 2)

    if temperature == "cool":
        recommended_undertones = ["Cool", "Neutral"]
        jewellery = ["Silver", "Pearl", "White Gold", "Oxidised Silver"]
        footwear = ["Silver Metallic", "Ivory", "Taupe", "Charcoal"]
        accessories = ["Pearl Clutch", "Dusty Rose Stole", "Charcoal Scarf"]
    elif temperature == "warm":
        recommended_undertones = ["Warm", "Olive", "Neutral"]
        jewellery = ["Antique Gold", "Champagne Gold", "Kundan", "Rose Gold"]
        footwear = ["Champagne Gold", "Tan", "Warm Beige", "Espresso"]
        accessories = ["Warm Beige Dupatta", "Gold Potli", "Tan Tote"]
    else:
        recommended_undertones = ["Neutral", "Warm", "Cool", "Olive"]
        jewellery = ["Champagne Gold", "Pearl", "Rose Gold", "Minimal Silver"]
        footwear = ["Nude Beige", "Champagne Gold", "Jet Black", "Ivory"]
        accessories = ["Structured Beige Clutch", "Champagne Stole", "Soft Gold Belt"]

    # Determine contrast & styling guidance for every skin tone depth inclusively
    skin_tone_guidance: Dict[str, Dict[str, str]] = {}
    contrast_tags_set = set()

    for depth, mst_idx in SKIN_TONE_TO_DEFAULT_MST.items():
        skin_lab = rgb_to_lab(hex_to_rgb(MONK_SKIN_TONES[mst_idx]["hex"]))
        lightness_diff = abs(L - skin_lab["L"])
        de = ciede2000(dominant_lab, skin_lab)

        if lightness_diff >= 36:
            label = "Bold contrast"
            note = (
                f"{dominant_name} creates a crisp, defined contrast against {depth.lower()} skin tones, "
                "giving the silhouette clear visual presence."
            )
        elif lightness_diff >= 20:
            label = "Balanced contrast"
            note = (
                f"{dominant_name} offers a poised, balanced contrast with {depth.lower()} skin tones "
                "that transitions effortlessly from daytime to evening."
            )
        elif de < 18:
            label = "Soft contrast"
            note = (
                f"{dominant_name} sits close in depth to {depth.lower()} skin tones for an understated, "
                "tonal soft contrast; pairing with metallic jewellery adds gentle definition."
            )
        else:
            label = "Harmonious combination"
            note = (
                f"{dominant_name} forms a smooth, harmonious combination with {depth.lower()} skin tones, "
                "allowing texture and drape to stand out."
            )
        skin_tone_guidance[depth] = {"label": label, "guidance": note}
        contrast_tags_set.add(label)

    if temperature in ("cool", "warm"):
        contrast_tags_set.add("Undertone complementary")
    else:
        contrast_tags_set.add("Versatile styling option")

    # Occasion suggestions based on lightness and chroma
    if L < 38 and chroma > 24:
        occasions = ["Festive Gatherings", "Evening Reception", "Celebrations"]
    elif L > 72 and chroma < 32:
        occasions = ["Daytime Outings", "Workwear", "Brunch", "Casual Elegance"]
    elif chroma > 42:
        occasions = ["Festive Occasions", "Family Celebrations", "Cultural Events"]
    else:
        occasions = ["Everyday Chic", "Office Wear", "Dinner Gatherings"]

    # Compose clear, editorial explanation
    secondary_note = (
        f" Accent notes of {', '.join(secondary_names[:2])} add subtle depth to the palette."
        if secondary_names
        else ""
    )
    if temperature == "cool":
        explanation = (
            f"{dominant_name} carries a cool-leaning tone that creates gentle harmony with cool and neutral "
            f"undertones, while offering a fresh, luminous contrast against deeper skin tones.{secondary_note} "
            f"{jewellery[0]} or {jewellery[1].lower()} jewellery pairs naturally with this shade."
        )
    elif temperature == "warm":
        explanation = (
            f"{dominant_name} brings warm richness that resonates with warm, olive, and neutral undertones "
            f"and creates a refined statement across light to very deep skin tones.{secondary_note} "
            f"{jewellery[0]} or {jewellery[1].lower()} accents highlight its warmth."
        )
    else:
        explanation = (
            f"{dominant_name} is a versatile neutral shade that adapts across undertones and skin tone depths, "
            f"allowing you to shift the mood between soft and defined contrast with accessories.{secondary_note}"
        )

    return {
        "recommended_undertones": recommended_undertones,
        "skin_tone_guidance": skin_tone_guidance,
        "contrast_tags": sorted(contrast_tags_set),
        "styling_explanation": explanation,
        "jewellery_colours": jewellery,
        "footwear_colours": footwear,
        "accessory_colours": accessories,
        "suggested_occasions": occasions,
        "disclaimer": (
            "Colour guidance is optional styling inspiration based on colour theory and garment pigment analysis; "
            "every shade can be worn beautifully according to your personal expression."
        ),
    }


def evaluate_product_for_customer(
    dominant_lab: Dict[str, float],
    temperature: str,
    customer_skin_tone: str,
    customer_undertone: str,
    customer_contrast: str = "Balanced",
) -> Dict[str, Any]:
    """Compute personalised styling badge and transparent reason for a specific customer profile."""
    mst_idx = SKIN_TONE_TO_DEFAULT_MST.get(customer_skin_tone, 5)
    skin_lab = rgb_to_lab(hex_to_rgb(MONK_SKIN_TONES[mst_idx]["hex"]))
    l_diff = abs(dominant_lab["L"] - skin_lab["L"])

    undertone_match = (
        customer_undertone in ("Neutral", "Unsure")
        or temperature == "neutral"
        or (customer_undertone == "Cool" and temperature == "cool")
        or (customer_undertone in ("Warm", "Olive") and temperature == "warm")
    )

    if l_diff >= 35:
        contrast_type = "Bold Contrast"
    elif l_diff <= 18:
        contrast_type = "Soft Contrast"
    else:
        contrast_type = "Balanced Contrast"

    if undertone_match and (
        (customer_contrast == "Bold" and contrast_type == "Bold Contrast")
        or (customer_contrast == "Soft" and contrast_type == "Soft Contrast")
        or (customer_contrast == "Balanced" and contrast_type == "Balanced Contrast")
    ):
        badge = "Matches Your Palette"
        label = "Harmonious combination"
    elif contrast_type == "Soft Contrast":
        badge = "Soft Contrast"
        label = "Soft contrast"
    elif contrast_type == "Bold Contrast":
        badge = "Bold Contrast"
        label = "Bold contrast"
    elif undertone_match:
        badge = "Matches Your Palette"
        label = "Undertone complementary"
    else:
        badge = "Explore Similar Colours"
        label = "Versatile styling option"

    reason = (
        f"Creates a {contrast_type.lower()} with {customer_skin_tone.lower()} skin depth"
        + (
            f" and aligns with {customer_undertone.lower()} undertone harmony."
            if undertone_match and customer_undertone != "Unsure"
            else "; style with neutral or metallic accessories to bridge undertones effortlessly."
        )
    )
    return {
        "badge": badge,
        "recommendation_label": label,
        "contrast_type": contrast_type,
        "reason": reason,
    }


def generate_personal_colour_palette(
    skin_tone: str,
    undertone: str,
    contrast_preference: str = "Balanced",
    favourite_colours: Optional[List[str]] = None,
    preferred_styles: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Generate a curated personal colour palette for the Personal AI Colour Studio."""
    if undertone == "Cool":
        clothing = [
            {"name": "Soft Lavender", "hex": "#C5B4D6"},
            {"name": "Dusty Rose", "hex": "#C69B98"},
            {"name": "Emerald Green", "hex": "#1B6B4F"},
            {"name": "Midnight Navy", "hex": "#1B2541"},
            {"name": "Plum", "hex": "#673A5C"},
            {"name": "Powder Blue", "hex": "#B5CBE0"},
        ]
        neutrals = [
            {"name": "Pure White", "hex": "#FFFFFF"},
            {"name": "Pearl Grey", "hex": "#D8D6D2"},
            {"name": "Charcoal", "hex": "#363638"},
            {"name": "Jet Black", "hex": "#141414"},
        ]
        jewellery = ["Silver", "White Gold", "Pearl", "Platinum"]
        target_temps = ["cool", "neutral"]
    elif undertone == "Warm":
        clothing = [
            {"name": "Terracotta", "hex": "#B85D43"},
            {"name": "Mustard Yellow", "hex": "#C99A2E"},
            {"name": "Olive Green", "hex": "#6B7242"},
            {"name": "Coral", "hex": "#E07462"},
            {"name": "Maroon", "hex": "#631B26"},
            {"name": "Peacock Teal", "hex": "#1C6B72"},
        ]
        neutrals = [
            {"name": "Ivory", "hex": "#FAF7F0"},
            {"name": "Warm Beige", "hex": "#E8DDCE"},
            {"name": "Champagne Gold", "hex": "#B89B5E"},
            {"name": "Espresso Brown", "hex": "#4A362B"},
        ]
        jewellery = ["Antique Gold", "Champagne Gold", "Rose Gold", "Copper"]
        target_temps = ["warm", "neutral"]
    elif undertone == "Olive":
        clothing = [
            {"name": "Burgundy", "hex": "#561D2A"},
            {"name": "Sage Green", "hex": "#98A990"},
            {"name": "Peacock Teal", "hex": "#1C6B72"},
            {"name": "Dusty Rose", "hex": "#C69B98"},
            {"name": "Caramel", "hex": "#B57B4C"},
            {"name": "Plum", "hex": "#673A5C"},
        ]
        neutrals = [
            {"name": "Cream", "hex": "#F2E8D5"},
            {"name": "Taupe", "hex": "#8E7F73"},
            {"name": "Champagne Gold", "hex": "#B89B5E"},
            {"name": "Jet Black", "hex": "#141414"},
        ]
        jewellery = ["Brushed Gold", "Champagne Gold", "Oxidised Silver", "Pearl"]
        target_temps = ["warm", "neutral"]
    else:  # Neutral or Unsure
        clothing = [
            {"name": "Dusty Rose", "hex": "#C69B98"},
            {"name": "Soft Lavender", "hex": "#C5B4D6"},
            {"name": "Teal Blue", "hex": "#235F6B"},
            {"name": "Sage Green", "hex": "#98A990"},
            {"name": "Ruby Red", "hex": "#8A192A"},
            {"name": "Champagne Gold", "hex": "#B89B5E"},
        ]
        neutrals = [
            {"name": "Ivory", "hex": "#FAF7F0"},
            {"name": "Warm Beige", "hex": "#E8DDCE"},
            {"name": "Taupe", "hex": "#8E7F73"},
            {"name": "Jet Black", "hex": "#141414"},
        ]
        jewellery = ["Champagne Gold", "Rose Gold", "Silver", "Pearl"]
        target_temps = ["neutral", "warm", "cool"]

    return {
        "skin_tone": skin_tone,
        "monk_skin_tone": SKIN_TONE_TO_DEFAULT_MST.get(skin_tone, 5),
        "undertone": undertone,
        "contrast_preference": contrast_preference,
        "target_temperatures": target_temps,
        "complementary_clothing_colours": clothing,
        "neutral_suggestions": neutrals,
        "jewellery_suggestions": jewellery,
        "favourite_colours": favourite_colours or [],
        "preferred_styles": preferred_styles or [],
        "styling_note": (
            f"Curated for {skin_tone.lower()} skin depth with {undertone.lower()} undertone notes "
            f"and a {contrast_preference.lower()} contrast sensibility. Treat this palette as creative inspiration."
        ),
    }

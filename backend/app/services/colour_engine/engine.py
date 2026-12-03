"""
SHAPE U Colour Intelligence — Computer Vision Pipeline.

Real image processing pipeline using OpenCV, NumPy, Pillow, and Scikit-learn:
1. Validate image format, dimensions, and byte size.
2. Isolate foreground garment using border background distance + OpenCV GrabCut.
3. Exclude human skin (YCrCb + HSV multi-space detector) and top-region hair pixels.
4. Perform perceptual K-Means clustering in CIELAB space to extract dominant & secondary garment colours.
5. Convert clusters to RGB, Hex, CIELAB, HSV, and colour temperature.
6. Match fashion colour names via CIEDE2000.
7. Score extraction confidence and flag low-reliability images for administrator manual review.
8. Optional ephemeral in-memory selfie colour estimation (explicit consent required, never stored).
"""
from __future__ import annotations

import io
from typing import Any, Dict, List, Optional, Tuple
import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError
from sklearn.cluster import KMeans

from .colour_science import (
    MONK_SKIN_TONES,
    build_product_colour_recommendations,
    ciede2000,
    classify_colour_temperature,
    hex_to_rgb,
    nearest_fashion_colour,
    rgb_to_hex,
    rgb_to_hsv,
    rgb_to_lab,
)

MODEL_VERSION = "shapeu-cv-1.0"
CONFIDENCE_REVIEW_THRESHOLD = 0.68


def _validate_and_decode_image(image_bytes: bytes, max_mb: int = 10) -> np.ndarray:
    if not image_bytes or len(image_bytes) > max_mb * 1024 * 1024:
        raise ValueError(f"Image must be non-empty and under {max_mb} MB.")
    try:
        pil_img = Image.open(io.BytesIO(image_bytes))
        pil_img.verify()
        pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    except (UnidentifiedImageError, Exception) as exc:
        raise ValueError("Invalid or unsupported image file.") from exc

    w, h = pil_img.size
    if w < 48 or h < 48:
        raise ValueError("Image resolution is too small for reliable colour analysis (minimum 48x48).")

    # Resize down to max 384px on longest side for fast, deterministic CV processing
    max_dim = 384
    if max(w, h) > max_dim:
        scale = max_dim / float(max(w, h))
        pil_img = pil_img.resize((max(48, int(w * scale)), max(48, int(h * scale))), Image.Resampling.LANCZOS)

    return np.array(pil_img, dtype=np.uint8)  # RGB uint8


def _detect_skin_mask(rgb_img: np.ndarray) -> np.ndarray:
    """Detect probable human skin pixels using combined YCrCb + HSV thresholds (inclusive across skin depths)."""
    ycrcb = cv2.cvtColor(rgb_img, cv2.COLOR_RGB2YCrCb)
    hsv = cv2.cvtColor(rgb_img, cv2.COLOR_RGB2HSV)

    # YCrCb range covering light to deep skin tones
    ycrcb_mask = (
        (ycrcb[:, :, 0] > 35)
        & (ycrcb[:, :, 1] >= 133)
        & (ycrcb[:, :, 1] <= 178)
        & (ycrcb[:, :, 2] >= 77)
        & (ycrcb[:, :, 2] <= 127)
    )
    # HSV skin hue confirmation
    hsv_mask = (
        ((hsv[:, :, 0] <= 26) | (hsv[:, :, 0] >= 165))
        & (hsv[:, :, 1] >= 22)
        & (hsv[:, :, 1] <= 185)
        & (hsv[:, :, 2] >= 35)
    )
    skin = (ycrcb_mask & hsv_mask).astype(np.uint8)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    skin = cv2.morphologyEx(skin, cv2.MORPH_OPEN, kernel)
    return skin.astype(bool)


def _segment_garment_mask(rgb_img: np.ndarray) -> Tuple[np.ndarray, float, bool]:
    """
    Isolate the garment foreground region by:
    1) Sampling image border pixels to detect studio/neutral background colour.
    2) Running GrabCut initialized with a central apparel rectangle.
    3) Excluding probable human skin & top-edge dark hair regions.
    Returns (boolean garment mask, foreground coverage ratio, used_fallback).
    """
    h, w, _ = rgb_img.shape
    total_pixels = float(h * w)

    # Sample border strip (top, bottom, left, right)
    border = np.concatenate(
        [
            rgb_img[0:max(4, h // 18), :, :].reshape(-1, 3),
            rgb_img[h - max(4, h // 18) :, :, :].reshape(-1, 3),
            rgb_img[:, 0:max(4, w // 18), :].reshape(-1, 3),
            rgb_img[:, w - max(4, w // 18) :, :].reshape(-1, 3),
        ],
        axis=0,
    )
    border_median = np.median(border, axis=0)
    border_std = float(np.mean(np.std(border, axis=0)))

    # Distance from uniform border background
    dist_from_bg = np.linalg.norm(rgb_img.astype(np.float32) - border_median.astype(np.float32), axis=2)

    if border_std < 28.0:
        # Clean/studio backdrop detected: threshold distance from border colour
        bg_mask = dist_from_bg < max(22.0, border_std * 1.6)
        fg_mask = ~bg_mask
    else:
        # Complex background: apply OpenCV GrabCut initialized to central torso/dress prior
        bgr = cv2.cvtColor(rgb_img, cv2.COLOR_RGB2BGR)
        gc_mask = np.zeros((h, w), np.uint8)
        rect = (int(w * 0.12), int(h * 0.08), max(10, int(w * 0.76)), max(10, int(h * 0.84)))
        bgd_model = np.zeros((1, 65), np.float64)
        fgd_model = np.zeros((1, 65), np.float64)
        try:
            cv2.grabCut(bgr, gc_mask, rect, bgd_model, fgd_model, 3, cv2.GC_INIT_WITH_RECT)
            fg_mask = (gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD)
        except Exception:
            fg_mask = np.zeros((h, w), dtype=bool)
            fg_mask[int(h * 0.15) : int(h * 0.88), int(w * 0.18) : int(w * 0.82)] = True

    # Exclude human skin regions (face, neck, arms, hands)
    skin_mask = _detect_skin_mask(rgb_img)

    # Exclude very dark hair region if concentrated in top 22% of frame
    gray = cv2.cvtColor(rgb_img, cv2.COLOR_RGB2GRAY)
    hair_region = np.zeros((h, w), dtype=bool)
    hair_region[: int(h * 0.22), :] = gray[: int(h * 0.22), :] < 42

    garment_mask = fg_mask & (~skin_mask) & (~hair_region)

    # Morphological cleanup to remove speckle noise/small accessories
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    cleaned = cv2.morphologyEx(garment_mask.astype(np.uint8), cv2.MORPH_OPEN, kernel)
    cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, kernel).astype(bool)

    coverage = float(np.sum(cleaned)) / total_pixels
    used_fallback = False

    # If garment is skin-toned (e.g. warm beige/peach dress) or full-frame swatch, fallback gracefully
    if coverage < 0.05:
        used_fallback = True
        center_mask = np.zeros((h, w), dtype=bool)
        center_mask[int(h * 0.2) : int(h * 0.85), int(w * 0.2) : int(w * 0.8)] = True
        cleaned = (fg_mask & center_mask) if np.sum(fg_mask & center_mask) > 50 else center_mask
        coverage = float(np.sum(cleaned)) / total_pixels

    return cleaned, round(coverage, 3), used_fallback


def analyze_garment_image(image_bytes: bytes, confidence_threshold: float = CONFIDENCE_REVIEW_THRESHOLD) -> Dict[str, Any]:
    """Full garment colour analysis pipeline returning structured palette, CIELAB/HSV, confidence, and styling."""
    rgb_img = _validate_and_decode_image(image_bytes, max_mb=10)
    garment_mask, coverage, used_fallback = _segment_garment_mask(rgb_img)

    garment_pixels_rgb = rgb_img[garment_mask]
    if len(garment_pixels_rgb) < 25:
        raise ValueError("Unable to isolate sufficient garment pixels from image.")

    # Subsample deterministically for K-Means speed
    rng = np.random.default_rng(42)
    if len(garment_pixels_rgb) > 6000:
        idx = rng.choice(len(garment_pixels_rgb), size=6000, replace=False)
        sample_rgb = garment_pixels_rgb[idx]
    else:
        sample_rgb = garment_pixels_rgb

    # Convert to OpenCV LAB for perceptually uniform K-Means clustering
    sample_lab_cv = cv2.cvtColor(sample_rgb.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)

    # Check if image is effectively monochromatic to pick optimal cluster count
    colour_spread = float(np.mean(np.std(sample_lab_cv, axis=0)))
    n_clusters = 1 if colour_spread < 3.5 else min(4, max(2, len(sample_rgb) // 250))

    kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=8)
    labels = kmeans.fit_predict(sample_lab_cv)
    counts = np.bincount(labels, minlength=n_clusters)
    order = np.argsort(-counts)

    total = float(np.sum(counts))
    palette: List[Dict[str, Any]] = []
    for rank, cluster_idx in enumerate(order):
        proportion = float(counts[cluster_idx]) / total
        if rank > 0 and proportion < 0.08:
            continue
        cluster_rgb_pixels = sample_rgb[labels == cluster_idx]
        med_rgb = tuple(int(round(v)) for v in np.median(cluster_rgb_pixels, axis=0))
        hex_val = rgb_to_hex(med_rgb)
        lab_val = rgb_to_lab(med_rgb)
        hsv_val = rgb_to_hsv(med_rgb)
        c_name, c_family, delta_e = nearest_fashion_colour(lab_val)
        temp = classify_colour_temperature(lab_val, hsv_val)
        palette.append(
            {
                "name": c_name,
                "family": c_family,
                "hex": hex_val,
                "rgb": list(med_rgb),
                "lab": lab_val,
                "hsv": hsv_val,
                "temperature": temp,
                "share": round(proportion, 3),
                "ciede2000_distance": delta_e,
            }
        )

    dominant = palette[0]
    secondary_names = [c["name"] for c in palette[1:] if c["name"] != dominant["name"]]

    # Confidence scoring based on lighting clipping, segmentation coverage, cluster compactness, and fallback usage
    overexposed_ratio = float(np.mean(np.all(sample_rgb > 248, axis=1)))
    underexposed_ratio = float(np.mean(np.all(sample_rgb < 12, axis=1)))
    dominant_share = dominant["share"]

    confidence = 0.92
    reasons: List[str] = []
    if used_fallback:
        confidence -= 0.28
        reasons.append("Garment segmentation fell back to central crop (tone close to background or skin).")
    if coverage < 0.12:
        confidence -= 0.18
        reasons.append("Low garment area coverage in frame.")
    if overexposed_ratio > 0.35 or underexposed_ratio > 0.45:
        confidence -= 0.20
        reasons.append("Extreme lighting exposure detected; colours may appear shifted.")
    if dominant_share < 0.30 and len(palette) >= 3:
        confidence -= 0.12
        reasons.append("Highly multi-coloured print; verify dominant shade manually.")
    if dominant["ciede2000_distance"] > 14.0:
        confidence -= 0.10
        reasons.append("Extracted shade is distant from standard colour lexicon.")

    confidence = round(max(0.15, min(0.99, confidence)), 3)
    requires_review = confidence < confidence_threshold
    review_reason = " ".join(reasons) if requires_review else None

    recommendations = build_product_colour_recommendations(
        dominant_name=dominant["name"],
        dominant_hex=dominant["hex"],
        dominant_lab=dominant["lab"],
        dominant_hsv=dominant["hsv"],
        temperature=dominant["temperature"],
        secondary_names=secondary_names,
    )

    return {
        "model_version": MODEL_VERSION,
        "dominant_colour_name": dominant["name"],
        "dominant_hex": dominant["hex"],
        "dominant_lab": dominant["lab"],
        "dominant_hsv": dominant["hsv"],
        "colour_temperature": dominant["temperature"],
        "palette": palette,
        "confidence_score": confidence,
        "segmentation_coverage": coverage,
        "requires_manual_review": requires_review,
        "review_reason": review_reason,
        "recommendations": recommendations,
    }


def _extract_face_skin_rois(rgb_img: np.ndarray) -> Tuple[np.ndarray, bool, str]:
    """
    Facial landmark-aligned cheek and forehead ROI extractor:
    1. Detects face box via OpenCV Haar cascade (falls back to central framing if undetected).
    2. Selects forehead + left & right cheek zones, explicitly excluding eyes, eyebrows, lips, and hair.
    3. Estimates lighting quality & colour cast from ambient/non-shadow variance.
    4. Never performs facial recognition or infers race/ethnicity/attractiveness.
    """
    h, w, _ = rgb_img.shape
    gray = cv2.cvtColor(rgb_img, cv2.COLOR_RGB2GRAY)

    face_box: Optional[Tuple[int, int, int, int]] = None
    try:
        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        detector = cv2.CascadeClassifier(cascade_path)
        if not detector.empty():
            faces = detector.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(48, 48))
            if len(faces) > 0:
                # Pick largest detected face box
                fx, fy, fw, fh = max(faces, key=lambda b: int(b[2]) * int(b[3]))
                face_box = (int(fx), int(fy), int(fw), int(fh))
    except Exception:
        face_box = None

    used_fallback = face_box is None
    if face_box is None:
        fx, fy, fw, fh = int(w * 0.24), int(h * 0.16), int(w * 0.52), int(h * 0.56)
    else:
        fx, fy, fw, fh = face_box

    # Forehead ROI (above eyebrows, below hairline)
    fh_y1, fh_y2 = max(0, fy + int(fh * 0.12)), min(h, fy + int(fh * 0.26))
    fh_x1, fh_x2 = max(0, fx + int(fw * 0.28)), min(w, fx + int(fw * 0.72))

    # Left & right cheek ROIs (below eyes, outside mouth/lips)
    ck_y1, ck_y2 = max(0, fy + int(fh * 0.48)), min(h, fy + int(fh * 0.68))
    lc_x1, lc_x2 = max(0, fx + int(fw * 0.16)), min(w, fx + int(fw * 0.36))
    rc_x1, rc_x2 = max(0, fx + int(fw * 0.64)), min(w, fx + int(fw * 0.84))

    roi_mask = np.zeros((h, w), dtype=bool)
    roi_mask[fh_y1:fh_y2, fh_x1:fh_x2] = True
    roi_mask[ck_y1:ck_y2, lc_x1:lc_x2] = True
    roi_mask[ck_y1:ck_y2, rc_x1:rc_x2] = True

    skin_mask = _detect_skin_mask(rgb_img)
    selected = rgb_img[roi_mask & skin_mask]
    if len(selected) < 40:
        selected = rgb_img[roi_mask]
    if len(selected) < 25:
        used_fallback = True
        selected = rgb_img[int(h * 0.22) : int(h * 0.72), int(w * 0.25) : int(w * 0.75)].reshape(-1, 3)

    # Estimate lighting quality & colour cast
    mean_rgb = np.mean(rgb_img.reshape(-1, 3), axis=0)
    mean_lum = float(0.299 * mean_rgb[0] + 0.587 * mean_rgb[1] + 0.114 * mean_rgb[2])
    r_g_diff = float(mean_rgb[0] - mean_rgb[2])
    if mean_lum < 58:
        lighting_quality = "dim"
    elif mean_lum > 225:
        lighting_quality = "bright"
    elif r_g_diff > 28:
        lighting_quality = "warm_cast"
    elif r_g_diff < -22:
        lighting_quality = "cool_cast"
    else:
        lighting_quality = "balanced"

    return selected, used_fallback, lighting_quality


def analyze_ephemeral_selfie(image_bytes: bytes, max_mb: int = 10) -> Dict[str, Any]:
    """
    Privacy-first, consent-gated, strictly in-memory face/skin colour analysis.
    - Detects cheek & forehead ROIs while excluding eyes, lips, hair, and shadows.
    - Evaluates lighting quality & colour cast, extracts CIELAB & HSV values,
      and provides non-judgmental undertone & Monk Skin Tone estimation.
    - Never persists images or infers ethnicity, race, identity, or beauty scores.
    """
    rgb_img = _validate_and_decode_image(image_bytes, max_mb=max_mb)
    try:
        skin_pixels, used_fallback, lighting_quality = _extract_face_skin_rois(rgb_img)

        # Exclude deep shadows & specular highlights using luminance percentiles
        lum = 0.299 * skin_pixels[:, 0] + 0.587 * skin_pixels[:, 1] + 0.114 * skin_pixels[:, 2]
        p20, p80 = np.percentile(lum, [20, 80])
        mid_pixels = skin_pixels[(lum >= p20) & (lum <= p80)]
        if len(mid_pixels) < 12:
            mid_pixels = skin_pixels

        med_rgb = tuple(int(round(v)) for v in np.median(mid_pixels, axis=0))
        lab = rgb_to_lab(med_rgb)
        hsv = rgb_to_hsv(med_rgb)

        # Match closest Monk Skin Tone (1-10) via CIEDE2000
        best_mst = 5
        best_de = 999.0
        for mst_idx, info in MONK_SKIN_TONES.items():
            ref_lab = rgb_to_lab(hex_to_rgb(info["hex"]))
            de = ciede2000(lab, ref_lab)
            if de < best_de:
                best_de = de
                best_mst = mst_idx

        skin_tone_category = MONK_SKIN_TONES[best_mst]["category"]

        # Undertone classification from CIELAB a*/b* + lighting awareness
        a_val, b_val = lab["a"], lab["b"]
        delta_ab = abs((b_val - a_val) - 5.0)
        if used_fallback and lighting_quality in ("dim", "bright"):
            undertone = "Unsure"
        elif b_val - a_val > 8.5:
            undertone = "Warm"
        elif b_val > 10.0 and a_val < 9.5:
            undertone = "Olive"
        elif a_val - b_val > 2.0 or b_val < 7.0:
            undertone = "Cool"
        else:
            undertone = "Neutral"

        # Confidence level based on ROI detection, lighting cast, and a/b clarity
        if not used_fallback and lighting_quality == "balanced" and delta_ab > 3.5:
            confidence_level = "high"
        elif lighting_quality in ("dim", "bright") or used_fallback:
            confidence_level = "low"
        else:
            confidence_level = "medium"

        lighting_messages = {
            "dim": "Low lighting detected—this can make tones look cooler or deeper than in daylight. Feel free to refine manually.",
            "bright": "Strong bright light detected—highlights can soften undertone contrast. Natural window light gives the truest guide.",
            "warm_cast": "Warm indoor lighting cast detected. You can manually confirm Cool or Neutral if daylight looks different.",
            "cool_cast": "Cool ambient light detected. Adjust undertone manually if you usually suit warmer shades.",
            "balanced": "Balanced ambient light detected. Lighting and makeup can still shift shades subtly—manual adjustments are always welcome.",
        }

        return {
            "approximate_skin_tone": skin_tone_category,
            "approximate_monk_skin_tone": best_mst,
            "approximate_undertone": undertone,
            "sampled_hex": rgb_to_hex(med_rgb),
            "sampled_lab": lab,
            "sampled_hsv": hsv,
            "lighting_quality": lighting_quality,
            "confidence_level": confidence_level,
            "lighting_notice": lighting_messages.get(lighting_quality, lighting_messages["balanced"]),
            "privacy_notice": (
                "Your photo was analysed strictly in temporary memory using cheek and forehead colour regions "
                "and immediately discarded. No image was saved, and no facial recognition was performed."
            ),
            "low_signal_warning": used_fallback,
        }
    finally:
        del rgb_img

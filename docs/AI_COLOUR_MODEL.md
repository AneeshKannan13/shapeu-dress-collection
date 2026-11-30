# SHAPE U Colour Intelligence — AI & Computer Vision Documentation

## 1. Pipeline Architecture (`ai_service/app/engine.py`)

Garment colour extraction never relies on an LLM. Every uploaded garment image passes through a deterministic computer vision pipeline:

1. **Image Validation**: Verifies file size, Pillow format integrity (`JPEG`, `PNG`, `WEBP`), and minimum/maximum pixel bounds; resizes cleanly to max 384px for deterministic speed.
2. **Background Isolation**: Samples outer border strips to measure backdrop uniformity. Studio/neutral backgrounds are segmented by colour-distance thresholding; complex scenes invoke OpenCV **GrabCut** initialized with a central garment prior.
3. **Human Skin & Hair Exclusion**: Applies a multi-space **YCrCb + HSV** skin detector spanning light to very deep skin tones, plus upper-frame dark hair exclusion, followed by morphological open/close filtering to remove small accessories and noise.
4. **Perceptual K-Means Clustering**: Converts garment pixels into **CIELAB** space and runs Scikit-learn `KMeans` to identify the dominant shade and significant secondary shades (≥ 8% share).
5. **Colour Space & Naming**: Computes RGB, Hex, D65 **CIELAB** (`L*, a*, b*`), **HSV**, colour temperature (`warm`, `cool`, `neutral`), and exact **CIEDE2000** ($\Delta E_{00}$) distance against a 60-shade fashion textile lexicon.
6. **Confidence & Manual Review Flagging**: Evaluates segmentation coverage, over/under-exposure ratios, cluster dominance, and $\Delta E_{00}$ distance. Any result scoring below `AI_CONFIDENCE_REVIEW_THRESHOLD` (default `0.68`) is flagged `requires_manual_review = true` with an explicit reason for administrator review.

## 2. Inclusive Harmony Engine (`ai_service/app/colour_science.py`)

- Supports 6 user-selectable skin tone depths (`Fair`, `Light`, `Medium`, `Tan`, `Deep`, `Very Deep`) backed internally by the **10-point Monk Skin Tone (MST)** scale, plus 5 undertones (`Warm`, `Cool`, `Neutral`, `Olive`, `Unsure`).
- Computes lightness separation ($\Delta L^*$) and $\Delta E_{00}$ contrast along with undertone warmth alignment to provide transparent labels:
  - *Harmonious combination*, *Soft contrast*, *Balanced contrast*, *Bold contrast*, *Undertone complementary*, *Versatile styling option*.
- **Ethical Guardrails**:
  - Zero beauty scores, zero skin-tone rankings, zero unverified compatibility percentages.
  - Never declares any skin tone unsuitable or unattractive.
  - Always surfaces recommendations as optional fashion styling inspiration.

## 3. Optional Ephemeral Selfie Analysis

- Strictly opt-in (`consent_confirmed=true` enforced server-side).
- Processes pixels solely in temporary RAM and discards image buffers immediately in a `finally` block—never written to disk or object storage.
- Performs simple central cheek-region CIELAB median sampling with zero facial recognition and zero inference of race, ethnicity, identity, or attractiveness.
- Displays lighting/camera/makeup caveats and encourages manual adjustment.

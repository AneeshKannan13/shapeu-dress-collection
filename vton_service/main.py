"""
Self-Hosted Inference Service wrapping open-source fashn-AI/fashn-vton-1.5:
https://github.com/fashn-AI/fashn-vton-1.5

Runs TryOnPipeline(weights_dir="./weights") over FastAPI with zero external API charges.
Set VTON_SELF_HOSTED_URL in backend to connect this GPU worker directly.
"""
from __future__ import annotations

import base64
import io
import os
from functools import lru_cache
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image

app = FastAPI(title="SHAPE U Self-Hosted FASHN VTON v1.5 Worker", version="1.5.0")

WEIGHTS_DIR = os.getenv("FASHN_VTON_WEIGHTS_DIR", "./weights")


@lru_cache(maxsize=1)
def get_pipeline():
    try:
        from fashn_vton import TryOnPipeline
    except ImportError as exc:
        raise RuntimeError(
            "fashn-vton package is not installed. Run `pip install git+https://github.com/fashn-AI/fashn-vton-1.5.git`."
        ) from exc
    return TryOnPipeline(weights_dir=WEIGHTS_DIR)


@app.get("/health")
def health():
    return {"status": "ok", "model": "fashn-vton-1.5", "weights_dir": WEIGHTS_DIR}


@app.post("/try-on")
async def infer_tryon(
    person_image: UploadFile = File(...),
    garment_image: UploadFile = File(...),
    category: str = Form(default="one-pieces"),
    garment_photo_type: str = Form(default="model"),
    num_timesteps: int = Form(default=25),
):
    if category not in ("tops", "bottoms", "one-pieces"):
        category = "one-pieces"

    p_bytes = await person_image.read()
    g_bytes = await garment_image.read()
    try:
        person = Image.open(io.BytesIO(p_bytes)).convert("RGB")
        garment = Image.open(io.BytesIO(g_bytes)).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid input image bytes.") from exc

    pipeline = get_pipeline()
    result = pipeline(
        person_image=person,
        garment_image=garment,
        category=category,
        garment_photo_type="flat-lay" if garment_photo_type == "flat-lay" else "model",
        num_timesteps=max(10, min(50, int(num_timesteps))),
        segmentation_free=True,
    )
    out_img = result.images[0]
    buf = io.BytesIO()
    out_img.save(buf, format="WEBP", quality=90)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return {"model": "fashn-vton-1.5", "result_data_uri": f"data:image/webp;base64,{b64}"}

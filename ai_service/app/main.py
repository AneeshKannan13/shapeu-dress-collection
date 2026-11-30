import os
from typing import List, Optional
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel

from .colour_science import (
    evaluate_product_for_customer,
    generate_personal_colour_palette,
)
from .engine import MODEL_VERSION, analyze_ephemeral_selfie, analyze_garment_image

AI_INTERNAL_API_KEY = os.getenv("AI_INTERNAL_API_KEY", "dev-internal-ai-key")

app = FastAPI(
    title="SHAPE U Colour Intelligence Service",
    version="1.0.0",
    description="Computer vision garment colour extraction and explainable fashion colour harmony service.",
)


def _verify_internal_key(x_ai_key: Optional[str]):
    if AI_INTERNAL_API_KEY and x_ai_key != AI_INTERNAL_API_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized internal AI service request.")


class PersonalPaletteRequest(BaseModel):
    skin_tone: str
    undertone: str
    contrast_preference: str = "Balanced"
    favourite_colours: List[str] = []
    preferred_styles: List[str] = []


class ProductMatchRequest(BaseModel):
    dominant_lab: dict
    colour_temperature: str
    customer_skin_tone: str
    customer_undertone: str
    customer_contrast: str = "Balanced"


@app.get("/health")
def health():
    return {"status": "ok", "service": "shapeu-colour-intelligence", "model_version": MODEL_VERSION}


@app.post("/analyze-garment")
async def analyze_garment_endpoint(
    file: UploadFile = File(...),
    x_ai_key: Optional[str] = Header(default=None),
):
    _verify_internal_key(x_ai_key)
    raw = await file.read()
    try:
        return analyze_garment_image(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/analyze-selfie")
async def analyze_selfie_endpoint(
    file: UploadFile = File(...),
    consent_confirmed: bool = Form(...),
    x_ai_key: Optional[str] = Header(default=None),
):
    _verify_internal_key(x_ai_key)
    if not consent_confirmed:
        raise HTTPException(status_code=400, detail="Explicit user consent is required before selfie colour analysis.")
    raw = await file.read()
    try:
        return analyze_ephemeral_selfie(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        del raw


@app.post("/personal-palette")
def personal_palette_endpoint(
    payload: PersonalPaletteRequest,
    x_ai_key: Optional[str] = Header(default=None),
):
    _verify_internal_key(x_ai_key)
    return generate_personal_colour_palette(
        skin_tone=payload.skin_tone,
        undertone=payload.undertone,
        contrast_preference=payload.contrast_preference,
        favourite_colours=payload.favourite_colours,
        preferred_styles=payload.preferred_styles,
    )


@app.post("/match-product")
def match_product_endpoint(
    payload: ProductMatchRequest,
    x_ai_key: Optional[str] = Header(default=None),
):
    _verify_internal_key(x_ai_key)
    return evaluate_product_for_customer(
        dominant_lab=payload.dominant_lab,
        temperature=payload.colour_temperature,
        customer_skin_tone=payload.customer_skin_tone,
        customer_undertone=payload.customer_undertone,
        customer_contrast=payload.customer_contrast,
    )

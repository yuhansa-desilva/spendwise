import json
from pathlib import Path
from typing import Annotated

import joblib
from fastapi import FastAPI
from pydantic import BaseModel, StringConstraints

BASE = Path(__file__).parent
MODEL_PATH = BASE / "models" / "categorizer.joblib"
METRICS_PATH = BASE / "models" / "categorizer_metrics.json"

# Starting guess: below this, the app should treat the prediction as "not sure".
# We will check this value against real data later.
CONFIDENCE_THRESHOLD = 0.5

model = joblib.load(MODEL_PATH)

app = FastAPI(title="SpendWise ML Service")


class CategorizeRequest(BaseModel):
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
    ]


@app.get("/")
def root():
    return {"message": "Hello from the SpendWise ML service"}


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": True}


@app.get("/model-info")
def model_info():
    with open(METRICS_PATH, encoding="utf-8") as f:
        return json.load(f)


@app.post("/categorize")
def categorize(request: CategorizeRequest):
    probabilities = model.predict_proba([request.description])[0]
    order = probabilities.argsort()[::-1]

    ranked = [
        {
            "category": str(model.classes_[i]),
            "probability": round(float(probabilities[i]), 4),
        }
        for i in order[:3]
    ]
    best = ranked[0]

    return {
        "description": request.description,
        "category": best["category"],
        "confidence": best["probability"],
        "confident": best["probability"] >= CONFIDENCE_THRESHOLD,
        "alternatives": ranked[1:],
    }
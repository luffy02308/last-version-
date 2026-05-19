"""
web/backend/ai_model.py
XGBoost wrapper — cherche model.pkl dans le même dossier que ce fichier.
"""
import os
import pickle
import warnings
import numpy as np
import logging
from typing import Dict, Any

logger = logging.getLogger(__name__)

# model.pkl est dans web/backend/ (même dossier que ce fichier)
MODEL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.pkl")
# Model has 3 classes: 0=Normal, 1=Moderate Dry Eye, 2=Severe Dry Eye
XGB_LABELS = ["Normal Eye", "Moderately Dry Eye", "Severely Dry Eye"]

_CACHED_MODEL = None

def load_model():
    global _CACHED_MODEL
    if _CACHED_MODEL is None:
        if os.path.exists(MODEL_PATH):
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    with open(MODEL_PATH, "rb") as f:
                        _CACHED_MODEL = pickle.load(f)
                logger.info("XGBoost loaded: %s  classes=%s", MODEL_PATH,
                            getattr(_CACHED_MODEL, "classes_", "?"))
            except Exception as e:
                logger.error("Error loading model.pkl: %s", e)
        else:
            logger.warning("model.pkl not found (%s) — using heuristic fallback.", MODEL_PATH)
    return _CACHED_MODEL

def predict(features_dict: Dict[str, Any]) -> Dict[str, Any]:
    model = load_model()
    try:
        temp       = float(features_dict.get("temp",       25.0) or 25.0)
        humidity   = float(features_dict.get("humidity",   50.0) or 50.0)
        lux        = float(features_dict.get("lux",       300.0) or 300.0)
        eye_temp   = float(features_dict.get("eye_temp",   34.0) or 34.0)
        blink_rate = float(features_dict.get("blink_rate", 12.0) or 12.0)

        if model is not None:
            vec = np.array([[temp, humidity, lux, eye_temp, blink_rate]], dtype=np.float32)
            pred_idx   = int(model.predict(vec)[0])
            confidence = 0.0
            if hasattr(model, "predict_proba"):
                confidence = float(np.max(model.predict_proba(vec)[0]))
            return {
                "prediction":     XGB_LABELS[pred_idx] if pred_idx < len(XGB_LABELS) else "Inconnu",
                "confidence":     round(confidence, 4),
                "status":         "success",
                "recommendation": _get_recommendation(pred_idx),
            }
        return _logic_fallback(blink_rate, eye_temp)
    except Exception as e:
        logger.error("Erreur prédiction : %s", e)
        return {"prediction": "Erreur système", "confidence": 0.0, "status": "error"}

def _logic_fallback(blink_rate: float, eye_temp: float) -> Dict[str, Any]:
    if blink_rate < 7:
        label, conf = XGB_LABELS[2], 0.80   # Severely Dry Eye
    elif blink_rate < 12:
        label, conf = XGB_LABELS[1], 0.70   # Moderately Dry Eye
    else:
        label, conf = XGB_LABELS[0], 0.90   # Normal Eye
    return {
        "prediction":     label,
        "confidence":     conf,
        "status":         "simulated",
        "recommendation": "Chargez un modèle réel pour plus de précision.",
    }

def _get_recommendation(idx: int) -> str:
    recs = [
        "Tout va bien. Continuez vos pauses régulières.",
        "Clignez des yeux plus souvent. Utilisez des larmes artificielles.",
        "Alerte : Sécheresse oculaire sévère. Consultez un ophtalmologue.",
    ]
    return recs[idx] if idx < len(recs) else ""

"""
Module prediction.py — PhytoVision (Projet IA #25)
Auteurs : Chaymae RIFKI & Imane OUBOUNI | Encadrant : Pr. Youness IDRISSI KHAMLICHI
Charge le modèle Keras et class_names.json, applique le prétraitement identique,
vérifie le rejet hors sujet (classe dédiée ou filtre préalable) et applique le seuil
d'incertitude validé sur le jeu de validation.
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import tensorflow as tf

from gradcam import compute_gradcam_heatmap, overlay_gradcam_on_image
from preprocessing import (
    compute_green_leaf_ratio,
    mask_leaf_background,
    preprocess_image,
    validate_and_load_image,
)

DEFAULT_UNCERTAINTY_THRESHOLD = 0.70  # Calibré via courbe précision-couverture (§8.9)
MIN_LEAF_PIXEL_RATIO = 0.06  # Seuil du filtre préalable hors feuille


class PlantDiseasePredictor:
    def __init__(
        self,
        model_path: Path,
        class_names_path: Path,
        mode: str = "mobilenetv2",
        uncertainty_threshold: float = DEFAULT_UNCERTAINTY_THRESHOLD,
    ) -> None:
        if not model_path.exists():
            raise FileNotFoundError(f"Modèle introuvable : {model_path}")
        if not class_names_path.exists():
            raise FileNotFoundError(f"Fichier des classes introuvable : {class_names_path}")

        self.model = tf.keras.models.load_model(model_path)
        with class_names_path.open("r", encoding="utf-8") as f:
            self.class_names: List[str] = json.load(f)
        self.mode = mode
        self.uncertainty_threshold = uncertainty_threshold

    @staticmethod
    def parse_class_label(raw_label: str) -> Dict[str, str]:
        if raw_label == "hors_feuille":
            return {"plant": "Hors sujet", "disease": "Non feuille", "health_status": "off_topic"}
        if "___" in raw_label:
            plant, disease = raw_label.split("___", 1)
            is_healthy = disease.lower() == "healthy"
            return {
                "plant": plant.replace("_", " "),
                "disease": "Feuille saine" if is_healthy else disease.replace("_", " "),
                "health_status": "healthy" if is_healthy else "diseased",
            }
        return {"plant": raw_label, "disease": "Inconnue", "health_status": "uncertain"}

    def predict_bytes(self, file_bytes: bytes) -> Dict[str, Any]:
        t0 = time.perf_counter()
        img = validate_and_load_image(file_bytes)

        # Étape 1 : Filtre préalable hors sujet (§8.9 / F11)
        leaf_ratio = compute_green_leaf_ratio(img)
        if leaf_ratio < MIN_LEAF_PIXEL_RATIO:
            return {
                "status": "off_topic",
                "is_leaf": False,
                "message": "Image signalée comme hors sujet : aucune structure foliaire suffisante détectée.",
                "leaf_pixel_ratio": round(leaf_ratio, 4),
                "inference_time_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # Étape 2 : Prétraitement identique à l'entraînement
        tensor = preprocess_image(img, mode=self.mode)  # type: ignore[arg-type]
        probs = self.model.predict(tensor, verbose=0)[0]

        top_indices = np.argsort(probs)[::-1][:3]
        best_idx = int(top_indices[0])
        best_score = float(probs[best_idx])
        best_label = self.class_names[best_idx]

        # Rejet si classe dédiée 'hors_feuille' prédite
        if best_label == "hors_feuille":
            return {
                "status": "off_topic",
                "is_leaf": False,
                "message": "Le modèle classe cette image comme hors feuille.",
                "confidence_score": round(best_score, 4),
                "inference_time_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        parsed = self.parse_class_label(best_label)
        is_uncertain = best_score < self.uncertainty_threshold

        # Étape 3 : Carte Grad-CAM + contrôle attention feuille vs fond
        heatmap, _ = compute_gradcam_heatmap(self.model, tensor, pred_index=best_idx)
        _, leaf_mask = mask_leaf_background(img)
        gradcam_data_url, focus_ratio = overlay_gradcam_on_image(
            img, heatmap, alpha=0.45, leaf_mask=leaf_mask
        )

        return {
            "status": "uncertain" if is_uncertain else parsed["health_status"],
            "is_leaf": True,
            "predicted_class": best_label,
            "plant": parsed["plant"],
            "disease": parsed["disease"],
            "confidence_score": round(best_score, 4),
            "uncertainty_threshold": self.uncertainty_threshold,
            "is_uncertain": is_uncertain,
            "warning": (
                "Résultat incertain : score inférieur au seuil validé, vérification humaine recommandée."
                if is_uncertain
                else "Score issu du modèle (probabilité non calibrée). Ne constitue pas un diagnostic agronomique certifié."
            ),
            "top_3": [
                {"class": self.class_names[int(i)], "score": round(float(probs[int(i)]), 4)}
                for i in top_indices
            ],
            "gradcam_overlay": gradcam_data_url,
            "focus_on_leaf_ratio": focus_ratio,
            "inference_time_ms": round((time.perf_counter() - t0) * 1000, 2),
        }

"""
Application Web Flask — PhytoVision (Projet IA #25)
Auteurs : Chaymae RIFKI & Imane OUBOUNI | Encadrant : Pr. Youness IDRISSI KHAMLICHI
Expose l'endpoint /predict avec validation stricte (JPEG/PNG, <= 5 Mo),
gestion contrôlée des erreurs et retour JSON + carte Grad-CAM.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR / "src"))

from prediction import PlantDiseasePredictor  # noqa: E402
from preprocessing import MAX_FILE_SIZE_BYTES  # noqa: E402

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_SIZE_BYTES

MODEL_PATH = Path(os.environ.get("MODEL_PATH", BASE_DIR / "models" / "plant_disease_model.keras"))
CLASSES_PATH = Path(os.environ.get("CLASSES_PATH", BASE_DIR / "models" / "class_names.json"))

predictor: PlantDiseasePredictor | None = None
startup_error: str | None = None

try:
    predictor = PlantDiseasePredictor(MODEL_PATH, CLASSES_PATH)
except Exception as exc:
    startup_error = str(exc)


@app.errorhandler(413)
def file_too_large(_error):
    return (
        jsonify(
            {
                "error": "Fichier trop volumineux. La taille maximale autorisée est fixée à 5 Mo."
            }
        ),
        413,
    )


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok" if predictor else "degraded", "model_error": startup_error})


@app.route("/predict", methods=["POST"])
def predict():
    if predictor is None:
        return (
            jsonify(
                {
                    "error": "Le modèle IA n'est pas chargé sur le serveur.",
                    "details": startup_error,
                }
            ),
            503,
        )

    if "image" not in request.files:
        return jsonify({"error": "Aucune image sélectionnée dans la requête."}), 400

    uploaded = request.files["image"]
    if not uploaded.filename:
        return jsonify({"error": "Nom de fichier manquant."}), 400

    try:
        result = predictor.predict_bytes(uploaded.read())
        return jsonify(result), 200
    except ValueError as val_err:
        return jsonify({"error": str(val_err)}), 400
    except Exception as exc:
        return jsonify({"error": f"Erreur interne lors de l'analyse : {exc}"}), 500


@app.route("/", methods=["GET"])
def index():
    return render_template("index.html")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)

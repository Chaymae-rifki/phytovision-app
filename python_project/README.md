# PhytoVision — Détection des maladies des plantes par Deep Learning

**Réalisé par :** Chaymae RIFKI & Imane OUBOUNI  
**Encadré par :** Pr. Youness IDRISSI KHAMLICHI  
**Module :** Intelligence Artificielle (Projet #25)

## Pipeline Technique
1. **Prétraitement & Segmentation OpenCV (HSV)** : Normalisation des images en `224×224` RGB et masquage de l'arrière-plan via espace couleur HSV (`src/preprocessing.py`).
2. **Séparation anti-fuite (SHA-256 & pHash)** : Regroupement des quasi-doublons avant le découpage `StratifiedGroupKFold` (70% / 15% / 15%) (`src/split.py`).
3. **Modélisation CNN & MobileNetV2** : Entraînement reproductible (`seed=42`) sous TensorFlow / Keras avec pondération des classes (`src/train.py`).
4. **Explicabilité Grad-CAM & Rejet hors sujet** : Visualisation des zones d'attention sur la feuille (`src/gradcam.py`) et filtrage par seuil de confiance (`src/prediction.py`).
5. **Serveur Flask** : API locale d'inférence et validation stricte des fichiers (`app/app.py`).

## Installation et lancement
```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app/app.py
```

## Sources des données
- **PlantVillage** : [Kaggle](https://www.kaggle.com/datasets/emmarex/plantdisease) · [GitHub (spMohanty)](https://github.com/spMohanty/PlantVillage-Dataset) · [Mendeley Data](https://data.mendeley.com/datasets/tywbtsjrjv/1)
- **PlantDoc** : [GitHub (pratikkayal)](https://github.com/pratikkayal/PlantDoc-Dataset)

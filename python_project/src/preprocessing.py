"""
Module preprocessing.py — PhytoVision (Projet IA #25)
Auteurs : Chaymae RIFKI & Imane OUBOUNI | Encadrant : Pr. Youness IDRISSI KHAMLICHI
Garantit un pipeline de prétraitement strictement identique entre l'entraînement
et l'inférence Flask, plus la segmentation du fond HSV pour le test de robustesse.
"""

from __future__ import annotations

import io
from typing import Literal, Tuple

import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError
import tensorflow as tf

TARGET_SIZE: Tuple[int, int] = (224, 224)
MAX_FILE_SIZE_BYTES: int = 5 * 1024 * 1024  # 5 Mo (Règle de gestion §5)
ALLOWED_FORMATS = {"JPEG", "PNG"}

ModelMode = Literal["cnn_baseline", "mobilenetv2"]


def validate_and_load_image(file_bytes: bytes) -> Image.Image:
    """
    Vérifie la taille (<= 5 Mo), la lisibilité et le format réel (JPEG/PNG).
    Lève ValueError avec un message clair en cas de fichier invalide ou corrompu.
    """
    if not file_bytes:
        raise ValueError("Aucune donnée reçue : le fichier est vide.")

    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        size_mb = len(file_bytes) / (1024 * 1024)
        raise ValueError(
            f"Fichier trop volumineux ({size_mb:.2f} Mo). La taille maximale autorisée est de 5 Mo."
        )

    try:
        img = Image.open(io.BytesIO(file_bytes))
        img.verify()  # Vérifie l'intégrité du flux image sans exécuter de contenu
    except (UnidentifiedImageError, Exception) as exc:
        raise ValueError("Fichier illisible ou non reconnu comme une image valide.") from exc

    # Réouverture après verify() pour charger les pixels
    img = Image.open(io.BytesIO(file_bytes))
    if img.format not in ALLOWED_FORMATS:
        raise ValueError(
            f"Format non supporté ({img.format}). Formats acceptés : JPEG, JPG, PNG."
        )

    return img.convert("RGB")


def preprocess_image(
    img: Image.Image,
    mode: ModelMode = "mobilenetv2",
    target_size: Tuple[int, int] = TARGET_SIZE,
) -> np.ndarray:
    """
    Redimensionne en 224x224 RGB et normalise selon l'architecture retenue.
    - cnn_baseline : mise à l'échelle [0, 1]
    - mobilenetv2  : tensorflow.keras.applications.mobilenet_v2.preprocess_input [-1, 1]
    Retourne un tenseur float32 de forme (1, 224, 224, 3).
    """
    resized = img.convert("RGB").resize(target_size, Image.Resampling.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32)

    if mode == "cnn_baseline":
        arr = arr / 255.0
    elif mode == "mobilenetv2":
        arr = tf.keras.applications.mobilenet_v2.preprocess_input(arr)
    else:
        raise ValueError(f"Mode de prétraitement inconnu : {mode}")

    return np.expand_dims(arr, axis=0)


def build_train_augmentation_layer() -> tf.keras.Sequential:
    """
    Augmentation appliquée UNIQUEMENT sur le jeu d'entraînement (§8.2).
    """
    return tf.keras.Sequential(
        [
            tf.keras.layers.RandomFlip("horizontal_and_vertical"),
            tf.keras.layers.RandomRotation(0.08),
            tf.keras.layers.RandomZoom(0.10),
            tf.keras.layers.RandomContrast(0.10),
        ],
        name="train_augmentation",
    )


def mask_leaf_background(img: Image.Image, neutral_value: int = 128) -> Tuple[Image.Image, np.ndarray]:
    """
    Protocole §8.7 — Robustesse au fond :
    Isole la feuille du fond uniforme ou complexe par seuillage HSV + morphologie
    afin de vérifier si le modèle s'appuie sur la feuille et non sur l'arrière-plan.
    Retourne (image_fond_masqué, masque_binaire_bool).
    """
    rgb = np.asarray(img.convert("RGB"), dtype=np.uint8)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)

    # Plages chromatiques couvrant le vert sain, le jaune chlorotique et le brun nécrotique
    mask_green_yellow = cv2.inRange(hsv, np.array([20, 25, 25]), np.array([95, 255, 255]))
    mask_brown_lesions = cv2.inRange(hsv, np.array([5, 30, 20]), np.array([22, 255, 220]))
    combined = cv2.bitwise_or(mask_green_yellow, mask_brown_lesions)

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    cleaned = cv2.morphologyEx(combined, cv2.MORPH_CLOSE, kernel)
    cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_OPEN, kernel)

    leaf_mask = cleaned > 0
    masked_rgb = np.full_like(rgb, fill_value=neutral_value)
    masked_rgb[leaf_mask] = rgb[leaf_mask]

    return Image.fromarray(masked_rgb), leaf_mask


def compute_green_leaf_ratio(img: Image.Image) -> float:
    """
    Filtre préalable simple pour l'aide à la détection d'images hors sujet (§8.9) :
    calcule la proportion de pixels végétaux plausibles dans l'image.
    """
    _, leaf_mask = mask_leaf_background(img)
    return float(np.mean(leaf_mask))

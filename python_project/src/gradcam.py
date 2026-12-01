"""
Module gradcam.py — PhytoVision (Projet IA #25)
Auteurs : Chaymae RIFKI & Imane OUBOUNI | Encadrant : Pr. Youness IDRISSI KHAMLICHI
Calcule la carte d'activation Grad-CAM sur la dernière couche convolutive
et mesure la part d'attention portée sur la feuille versus l'arrière-plan.
"""

from __future__ import annotations

import base64
import io
from typing import Optional, Tuple

import cv2
import numpy as np
from PIL import Image
import tensorflow as tf


def find_last_conv_layer(model: tf.keras.Model) -> str:
    """Identifie automatiquement la dernière couche convolutive du modèle."""
    for layer in reversed(model.layers):
        if isinstance(layer, tf.keras.layers.Conv2D):
            return layer.name
        if isinstance(layer, tf.keras.Model):
            for sub in reversed(layer.layers):
                if isinstance(sub, tf.keras.layers.Conv2D):
                    return f"{layer.name}/{sub.name}"
    raise ValueError("Aucune couche Conv2D trouvée pour le calcul Grad-CAM.")


def compute_gradcam_heatmap(
    model: tf.keras.Model,
    preprocessed_tensor: np.ndarray,
    last_conv_layer_name: Optional[str] = None,
    pred_index: Optional[int] = None,
) -> Tuple[np.ndarray, int]:
    """
    Calcule la carte Grad-CAM normalisée [0, 1] pour la classe prédite.
    """
    layer_name = last_conv_layer_name or find_last_conv_layer(model)
    target_layer = model.get_layer(layer_name.split("/")[0])

    grad_model = tf.keras.Model(
        inputs=model.inputs,
        outputs=[target_layer.output, model.output],
    )

    with tf.GradientTape() as tape:
        conv_outputs, predictions = grad_model(preprocessed_tensor, training=False)
        if pred_index is None:
            pred_index = int(tf.argmax(predictions[0]))
        class_channel = predictions[:, pred_index]

    grads = tape.gradient(class_channel, conv_outputs)
    pooled_grads = tf.reduce_mean(grads, axis=(0, 1, 2))
    conv_outputs = conv_outputs[0]

    heatmap = conv_outputs @ pooled_grads[..., tf.newaxis]
    heatmap = tf.squeeze(heatmap)
    heatmap = tf.maximum(heatmap, 0) / (tf.math.reduce_max(heatmap) + 1e-8)
    return heatmap.numpy(), pred_index


def overlay_gradcam_on_image(
    original_img: Image.Image,
    heatmap: np.ndarray,
    alpha: float = 0.45,
    leaf_mask: Optional[np.ndarray] = None,
) -> Tuple[str, Optional[float]]:
    """
    Superpose la carte Grad-CAM (colormap JET) à l'image RGB d'origine
    et retourne l'image encodée en base64 PNG + le ratio d'attention sur la feuille.
    """
    rgb = np.asarray(original_img.convert("RGB"), dtype=np.uint8)
    h, w = rgb.shape[:2]

    heatmap_resized = cv2.resize(heatmap, (w, h), interpolation=cv2.INTER_CUBIC)
    heatmap_uint8 = np.uint8(255 * np.clip(heatmap_resized, 0.0, 1.0))

    jet_bgr = cv2.applyColorMap(heatmap_uint8, cv2.COLORMAP_JET)
    jet_rgb = cv2.cvtColor(jet_bgr, cv2.COLOR_BGR2RGB)

    blended = np.uint8((1.0 - alpha) * rgb + alpha * jet_rgb)

    focus_on_leaf_ratio: Optional[float] = None
    if leaf_mask is not None and leaf_mask.shape[:2] == (h, w):
        total_energy = float(np.sum(heatmap_resized)) + 1e-8
        leaf_energy = float(np.sum(heatmap_resized[leaf_mask]))
        focus_on_leaf_ratio = round(leaf_energy / total_energy, 4)

    buf = io.BytesIO()
    Image.fromarray(blended).save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}", focus_on_leaf_ratio

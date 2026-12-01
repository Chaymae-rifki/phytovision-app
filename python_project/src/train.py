"""
Module train.py — PhytoVision (Projet IA #25)
Auteurs : Chaymae RIFKI & Imane OUBOUNI | Encadrant : Pr. Youness IDRISSI KHAMLICHI
- Seeds fixées (Python, NumPy, TensorFlow) = 42 pour reproductibilité.
- Modèle de référence : CNN (Conv2D, MaxPooling2D, GlobalAveragePooling2D, Dense, Dropout).
- Modèle comparatif : MobileNetV2 préentraîné ImageNet (Transfer Learning + Fine-Tuning).
- Pondération des classes (class weights) + EarlyStopping + ModelCheckpoint.
"""

from __future__ import annotations

import json
import os
import random
from pathlib import Path
from typing import Dict, List

import numpy as np
import tensorflow as tf
from sklearn.utils.class_weight import compute_class_weight

from preprocessing import build_train_augmentation_layer

SEED = 42


def set_reproducibility_seeds(seed: int = SEED) -> None:
    os.environ["PYTHONHASHSEED"] = str(seed)
    random.seed(seed)
    np.random.seed(seed)
    tf.random.set_seed(seed)


def build_baseline_cnn(num_classes: int, input_shape=(224, 224, 3)) -> tf.keras.Model:
    """CNN de référence (§8.4)."""
    inputs = tf.keras.Input(shape=input_shape, name="leaf_rgb_input")
    x = build_train_augmentation_layer()(inputs)

    for filters in (32, 64, 128, 256):
        x = tf.keras.layers.Conv2D(filters, (3, 3), padding="same", activation="relu")(x)
        x = tf.keras.layers.BatchNormalization()(x)
        x = tf.keras.layers.MaxPooling2D((2, 2))(x)

    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dense(256, activation="relu")(x)
    x = tf.keras.layers.Dropout(0.4)(x)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax", name="predictions")(x)

    model = tf.keras.Model(inputs=inputs, outputs=outputs, name="cnn_baseline_plant_disease")
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def build_mobilenetv2_transfer(
    num_classes: int, input_shape=(224, 224, 3), fine_tune_at: int = 120
) -> tuple[tf.keras.Model, tf.keras.Model]:
    """Modèle comparatif MobileNetV2 préentraîné ImageNet (§8.4)."""
    base_model = tf.keras.applications.MobileNetV2(
        input_shape=input_shape,
        include_top=False,
        weights="imagenet",
    )
    base_model.trainable = False  # Phase 1 : gel du backbone

    inputs = tf.keras.Input(shape=input_shape, name="leaf_rgb_input")
    x = build_train_augmentation_layer()(inputs)
    x = base_model(x, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(0.3)(x)
    x = tf.keras.layers.Dense(256, activation="relu")(x)
    x = tf.keras.layers.Dropout(0.2)(x)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax", name="predictions")(x)

    model = tf.keras.Model(inputs=inputs, outputs=outputs, name="mobilenetv2_plant_disease")
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model, base_model


def compute_balanced_class_weights(y_train: np.ndarray) -> Dict[int, float]:
    """Gestion du déséquilibre de classes (§8.5)."""
    classes = np.unique(y_train)
    weights = compute_class_weight(class_weight="balanced", classes=classes, y=y_train)
    return {int(cls): float(w) for cls, w in zip(classes, weights)}


def get_training_callbacks(checkpoint_path: Path) -> List[tf.keras.callbacks.Callback]:
    checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
    return [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss",
            patience=5,
            restore_best_weights=True,
            verbose=1,
        ),
        tf.keras.callbacks.ModelCheckpoint(
            filepath=str(checkpoint_path),
            monitor="val_loss",
            save_best_only=True,
            verbose=1,
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss", factor=0.3, patience=2, min_lr=1e-6, verbose=1
        ),
    ]


def save_class_names(class_names: List[str], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as f:
        json.dump(class_names, f, indent=2, ensure_ascii=False)

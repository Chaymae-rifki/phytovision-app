"""
Module evaluation.py — PhytoVision (Projet IA #25)
Auteurs : Chaymae RIFKI & Imane OUBOUNI | Encadrant : Pr. Youness IDRISSI KHAMLICHI
Évaluation complète sur le jeu de test isolé :
- Accuracy, Precision/Recall/F1 macro et pondéré, matrice de confusion.
- Protocole de robustesse au fond (comparaison test normal vs test à fond masqué).
- Courbe précision-couverture sur validation pour justifier le seuil d'incertitude.
"""

from __future__ import annotations

from typing import Dict, List, Tuple

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)


def evaluate_multiclass(
    y_true: np.ndarray, y_pred: np.ndarray, class_names: List[str]
) -> Dict:
    return {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision_macro": float(precision_score(y_true, y_pred, average="macro", zero_division=0)),
        "recall_macro": float(recall_score(y_true, y_pred, average="macro", zero_division=0)),
        "f1_macro": float(f1_score(y_true, y_pred, average="macro", zero_division=0)),
        "f1_weighted": float(f1_score(y_true, y_pred, average="weighted", zero_division=0)),
        "confusion_matrix": confusion_matrix(y_true, y_pred).tolist(),
        "per_class_report": classification_report(
            y_true, y_pred, target_names=class_names, output_dict=True, zero_division=0
        ),
    }


def evaluate_background_robustness(
    normal_metrics: Dict, masked_metrics: Dict
) -> Dict:
    """
    Compare les métriques entre images originales et images à fond masqué (§8.7).
    Une chute importante signale un biais de fond à documenter comme limite.
    """
    acc_drop = normal_metrics["accuracy"] - masked_metrics["accuracy"]
    f1_drop = normal_metrics["f1_macro"] - masked_metrics["f1_macro"]
    return {
        "normal_accuracy": round(normal_metrics["accuracy"], 4),
        "masked_accuracy": round(masked_metrics["accuracy"], 4),
        "accuracy_delta": round(-acc_drop, 4),
        "normal_f1_macro": round(normal_metrics["f1_macro"], 4),
        "masked_f1_macro": round(masked_metrics["f1_macro"], 4),
        "f1_macro_delta": round(-f1_drop, 4),
        "background_dependency_flag": acc_drop > 0.10 or f1_drop > 0.10,
    }


def compute_precision_coverage_curve(
    y_true_val: np.ndarray, probs_val: np.ndarray, thresholds: np.ndarray | None = None
) -> List[Tuple[float, float, float]]:
    """
    Calcule la courbe (seuil, précision, couverture) sur le jeu de validation (§8.9)
    pour sélectionner le seuil garantissant le niveau de précision visé.
    """
    if thresholds is None:
        thresholds = np.linspace(0.40, 0.95, 12)

    max_probs = np.max(probs_val, axis=1)
    y_pred = np.argmax(probs_val, axis=1)
    n_total = len(y_true_val)

    curve: List[Tuple[float, float, float]] = []
    for tau in thresholds:
        accepted = max_probs >= tau
        coverage = float(np.sum(accepted) / n_total)
        if np.sum(accepted) == 0:
            precision = 1.0
        else:
            precision = float(np.mean(y_pred[accepted] == y_true_val[accepted]))
        curve.append((round(float(tau), 2), round(precision, 4), round(coverage, 4)))
    return curve

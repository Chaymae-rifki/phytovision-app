"""
Module split.py — PhytoVision (Projet IA #25)
Auteurs : Chaymae RIFKI & Imane OUBOUNI | Encadrant : Pr. Youness IDRISSI KHAMLICHI
Prévention stricte de la fuite de données :
1. Hachage exact SHA-256 pour regrouper/supprimer les doublons stricts.
2. Hachage perceptuel (pHash) + clustering par distance de Hamming (<= seuil documenté).
3. Découpage stratifié par groupe (StratifiedGroupKFold) en 70% Train / 15% Val / 15% Test.
4. Contrôle post-split vérifiant qu'aucune paire proche ne traverse les ensembles.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Dict, List, Tuple

import imagehash
import numpy as np
import pandas as pd
from PIL import Image
from sklearn.model_selection import StratifiedGroupKFold

SEED = 42
DEFAULT_PHASH_THRESHOLD = 6  # Distance de Hamming maximale (sur 64 bits)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_image_hashes(dataset_dir: Path) -> pd.DataFrame:
    """Parcourt l'arborescence PlantVillage/<classe>/<image> et calcule SHA-256 + pHash."""
    records: List[Dict] = []
    valid_ext = {".jpg", ".jpeg", ".png"}

    for class_dir in sorted(p for p in dataset_dir.iterdir() if p.is_dir()):
        label = class_dir.name
        for img_path in sorted(class_dir.iterdir()):
            if img_path.suffix.lower() not in valid_ext:
                continue
            try:
                file_hash = sha256_file(img_path)
                with Image.open(img_path) as im:
                    phash = imagehash.phash(im.convert("RGB"))
                records.append(
                    {
                        "path": str(img_path),
                        "label": label,
                        "sha256": file_hash,
                        "phash_hex": str(phash),
                        "phash_int": int(str(phash), 16),
                    }
                )
            except Exception as exc:
                print(f"[AVERTISSEMENT] Fichier illisible ignoré ({img_path}): {exc}")

    return pd.DataFrame(records)


def build_near_duplicate_groups(
    df: pd.DataFrame, hamming_threshold: int = DEFAULT_PHASH_THRESHOLD
) -> pd.DataFrame:
    """
    Regroupe les doublons exacts (SHA-256) et quasi-doublons (pHash <= seuil)
    via une structure Union-Find par classe pour ne jamais couper une même feuille.
    """
    df = df.copy().reset_index(drop=True)
    n = len(df)
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    # 1. Doublons exacts SHA-256
    for _, idx_group in df.groupby("sha256").groups.items():
        indices = list(idx_group)
        for j in indices[1:]:
            union(indices[0], j)

    # 2. Quasi-doublons pHash intra-classe
    for _, idx_group in df.groupby("label").groups.items():
        indices = list(idx_group)
        hashes = df.loc[indices, "phash_int"].to_numpy(dtype=np.uint64)
        for i in range(len(indices)):
            # Comparaison vectorisée par XOR + popcount
            xor_vals = np.bitwise_xor(hashes[i], hashes[i + 1 :])
            distances = np.array([int(v).bit_count() for v in xor_vals])
            matches = np.where(distances <= hamming_threshold)[0]
            for m in matches:
                union(indices[i], indices[i + 1 + int(m)])

    df["group_id"] = [find(i) for i in range(n)]
    return df


def stratified_group_split(
    df: pd.DataFrame, seed: int = SEED
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, Dict]:
    """
    Découpage 70% Train / 15% Validation / 15% Test sans fuite de groupe.
    """
    # Étape 1 : ~70% Train vs ~30% Temp via StratifiedGroupKFold (n_splits=10 -> 3 folds temp)
    sgkf_outer = StratifiedGroupKFold(n_splits=10, shuffle=True, random_state=seed)
    folds = list(sgkf_outer.split(df, df["label"], df["group_id"]))

    test_val_idx = np.concatenate([folds[0][1], folds[1][1], folds[2][1]])
    train_mask = np.ones(len(df), dtype=bool)
    train_mask[test_val_idx] = False

    train_df = df[train_mask].copy()
    temp_df = df[~train_mask].copy().reset_index(drop=True)

    # Étape 2 : Séparation égale du bloc Temp (30%) en 15% Validation et 15% Test
    sgkf_inner = StratifiedGroupKFold(n_splits=2, shuffle=True, random_state=seed)
    val_idx, test_idx = next(sgkf_inner.split(temp_df, temp_df["label"], temp_df["group_id"]))
    val_df = temp_df.iloc[val_idx].copy()
    test_df = temp_df.iloc[test_idx].copy()

    # Contrôle strict post-split : intersection des groupes doit être vide
    g_train = set(train_df["group_id"])
    g_val = set(val_df["group_id"])
    g_test = set(test_df["group_id"])

    assert g_train.isdisjoint(g_val), "FUITE DÉTECTÉE entre Train et Validation !"
    assert g_train.isdisjoint(g_test), "FUITE DÉTECTÉE entre Train et Test !"
    assert g_val.isdisjoint(g_test), "FUITE DÉTECTÉE entre Validation et Test !"

    group_sizes = df.groupby("group_id").size()
    audit_report = {
        "seed": seed,
        "total_images": int(len(df)),
        "total_groups": int(df["group_id"].nunique()),
        "mean_group_size": float(round(group_sizes.mean(), 3)),
        "train_count": int(len(train_df)),
        "val_count": int(len(val_df)),
        "test_count": int(len(test_df)),
        "cross_split_group_leakage": 0,
    }
    return train_df, val_df, test_df, audit_report


def save_split_artifacts(
    output_dir: Path,
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    audit_report: Dict,
) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    train_df.to_csv(output_dir / "train_split.csv", index=False)
    val_df.to_csv(output_dir / "val_split.csv", index=False)
    test_df.to_csv(output_dir / "test_split.csv", index=False)
    with (output_dir / "leakage_audit.json").open("w", encoding="utf-8") as f:
        json.dump(audit_report, f, indent=2, ensure_ascii=False)

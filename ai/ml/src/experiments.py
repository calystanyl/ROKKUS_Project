"""
experiments.py – Eksperimen Feature Engineering & Model Forecasting
====================================================================
Capstone Asah 2026 | Tim A26-CS159

Membandingkan secara adil (pada split data yang sama):
1. Classification: Fitur Dasar vs Fitur + Feature Engineering (Macro F1)
2. Forecasting: Fitur Dasar vs Fitur + Feature Engineering (MAE, RMSE)
3. Forecasting: Perbandingan GBR, GBR-Regularized, Ridge, RandomForest vs Naive Baseline

Jalankan:
  cd ai/ml
  python src/experiments.py
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import yaml
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import f1_score, mean_absolute_error, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OrdinalEncoder, StandardScaler

from src.preprocessing import run_preprocessing
from src.forecast import train_and_evaluate_forecast

BASE_FEATURES_NUM = ["stok_saat_ini", "batas_minimum", "barang_masuk", "barang_keluar"]
ENGINEERED_FEATURES_NUM = [
    "avg_keluar_7h",
    "days_of_cover",
    "rasio_stok",
    "total_masuk_7h",
    "total_keluar_7h",
]
CAT_FEATURES = ["kategori", "rasa"]


def _make_preprocessor(num_cols: list[str], cat_cols: list[str]) -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), num_cols),
            (
                "cat",
                OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1),
                cat_cols,
            ),
        ]
    )


def run_classification_fe_experiment(config_path: Path) -> pd.DataFrame:
    """Bandingkan Macro F1 classification dengan fitur dasar vs fitur + FE."""
    data = run_preprocessing(config_path)
    X_train, X_test = data["X_train"], data["X_test"]
    y_train, y_test = data["y_train"], data["y_test"]

    models = {
        "LogisticRegression": LogisticRegression(
            max_iter=1000, class_weight="balanced", random_state=42
        ),
        "RandomForest": RandomForestClassifier(
            n_estimators=100, class_weight="balanced", random_state=42
        ),
        "GradientBoosting": GradientBoostingClassifier(
            n_estimators=100, random_state=42
        ),
    }

    rows = []
    for feat_set_name, num_cols in [
        ("base_only", BASE_FEATURES_NUM),
        ("base_plus_fe", BASE_FEATURES_NUM + ENGINEERED_FEATURES_NUM),
    ]:
        cols = num_cols + CAT_FEATURES
        for model_name, clf in models.items():
            pipe = Pipeline(
                steps=[
                    ("prep", _make_preprocessor(num_cols, CAT_FEATURES)),
                    ("clf", clf),
                ]
            )
            pipe.fit(X_train[cols], y_train)
            preds = pipe.predict(X_test[cols])
            macro_f1 = f1_score(y_test, preds, average="macro", zero_division=0)
            rows.append(
                {
                    "task": "classification",
                    "feature_set": feat_set_name,
                    "model": model_name,
                    "macro_f1": round(float(macro_f1), 4),
                }
            )
    return pd.DataFrame(rows)


def run_forecasting_experiments(config_path: Path, horizon: int = 7) -> pd.DataFrame:
    """Jalankan evaluasi forecasting menggunakan pipeline dataset terbaru.

    Catatan: evaluasi langsung hanya untuk target kebutuhan hari berikutnya (t+1)
    pada 30 hari transaksi; parameter `horizon` tidak memengaruhi evaluasi ini.
    Horizon 7/14/30 hari adalah proyeksi, bukan hasil evaluasi langsung.
    """
    import tempfile

    # Simpan artefak ke direktori sementara agar model produksi tidak tertimpa.
    with tempfile.TemporaryDirectory() as tmp:
        meta = train_and_evaluate_forecast(
            model_path=Path(tmp) / "forecast_model.joblib",
            meta_path=Path(tmp) / "forecast_metadata.json",
        )
    return pd.DataFrame(meta["results"])


if __name__ == "__main__":
    ml_dir = Path(__file__).parent.parent
    cfg_path = ml_dir / "configs" / "config.yaml"

    clf_df = run_classification_fe_experiment(cfg_path)
    fc_df = run_forecasting_experiments(cfg_path, horizon=7)

    print("=== CLASSIFICATION FE EXPERIMENT ===")
    print(clf_df.to_string(index=False))
    print("\n=== FORECASTING EXPERIMENT (horizon=7) ===")
    print(fc_df.to_string(index=False))

    out_dir = ml_dir / "reports"
    out_dir.mkdir(parents=True, exist_ok=True)
    clf_df.to_csv(out_dir / "experiment_classification_fe.csv", index=False)
    fc_df.to_csv(out_dir / "experiment_forecasting.csv", index=False)

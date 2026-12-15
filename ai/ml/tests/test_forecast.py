"""Unit tests untuk pipeline forecasting terbaru (dataset resmi ROKKUS)."""

import hashlib
import json
from pathlib import Path

import joblib
import pytest
import yaml

from src.forecast import (
    ALL_FEATURES,
    reconstruct_daily_stock,
    build_forecast_features,
    train_and_evaluate_forecast,
    predict_future_stock,
)

CONFIG_PATH = Path(__file__).parent.parent / "configs" / "config.yaml"
MODELS_DIR = Path(__file__).parent.parent / "models"


def test_reconstruct_daily_stock_shape_and_non_negative():
    df = reconstruct_daily_stock()
    assert not df.empty
    assert df["product_id"].nunique() == 29
    assert (df["stok_saat_ini"] >= 0).all()


def test_build_forecast_features_no_nulls():
    df_daily = reconstruct_daily_stock()
    df_feat, y = build_forecast_features(df_daily)
    assert len(df_feat) == len(y)
    assert not y.isna().any()


PROD_FILES = [
    MODELS_DIR / "forecast_model.joblib",
    MODELS_DIR / "forecast_metadata.json",
    MODELS_DIR / "best_model.joblib",
    MODELS_DIR / "metadata.json",
]


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_train_and_evaluate_forecast_beats_baseline(tmp_path):
    meta = train_and_evaluate_forecast(
        model_path=tmp_path / "forecast_model.joblib",
        meta_path=tmp_path / "forecast_metadata.json",
    )
    res = {r["model"]: r for r in meta["results"]}
    assert res["GradientBoostingRegressor"]["mae"] < res["NaiveForecast"]["mae"]
    assert res["GradientBoostingRegressor"]["rmse"] < res["NaiveForecast"]["rmse"]
    assert (tmp_path / "forecast_model.joblib").exists()
    assert (tmp_path / "forecast_metadata.json").exists()


def test_training_does_not_overwrite_production_models(tmp_path):
    existing = [p for p in PROD_FILES if p.exists()]
    before = {p: _sha256(p) for p in existing}
    train_and_evaluate_forecast(
        model_path=tmp_path / "m.joblib", meta_path=tmp_path / "m.json"
    )
    after = {p: _sha256(p) for p in existing}
    assert before == after


def test_forecast_metadata_is_complete(tmp_path):
    meta_path = tmp_path / "meta.json"
    train_and_evaluate_forecast(
        model_path=tmp_path / "m.joblib", meta_path=meta_path
    )
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    for key in (
        "dataset_sumber", "dataset_pendukung", "jumlah_transaksi", "jumlah_sku",
        "rentang_tanggal", "features", "target", "chronological_split",
        "best_ml_model", "results", "asumsi", "keterbatasan",
    ):
        assert key in meta, key
    assert meta["features"] == ALL_FEATURES
    assert meta["dataset_sumber"].endswith("transaksi_stok.csv")
    assert meta["jumlah_sku"] == 29
    assert meta["jumlah_transaksi"] == 300
    for r in meta["results"]:
        assert {"model", "mae", "rmse", "wape"} <= set(r)


@pytest.fixture(scope="module")
def temp_forecast_model(tmp_path_factory):
    """Latih model ke direktori sementara; model produksi tidak disentuh."""
    d = tmp_path_factory.mktemp("forecast_model")
    model_path = d / "forecast_model.joblib"
    train_and_evaluate_forecast(
        model_path=model_path, meta_path=d / "forecast_metadata.json"
    )
    return joblib.load(model_path)


def test_predict_future_stock_non_negative_and_status(temp_forecast_model):
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        cfg = yaml.safe_load(f)
    model = temp_forecast_model

    res_low = predict_future_stock(
        {
            "stok_saat_ini": 0.0,
            "batas_minimum": 5.0,
            "barang_masuk": 0.0,
            "barang_keluar": 3.0,
            "avg_keluar_7h": 3.0,
            "kategori": "Roti Kukus",
        },
        horizon=7,
        model=model,
        cfg=cfg,
    )
    assert res_low["predicted_stock"] == 0.0
    assert res_low["predicted_status"] == "habis"

    res_high = predict_future_stock(
        {
            "stok_saat_ini": 100.0,
            "batas_minimum": 5.0,
            "barang_masuk": 10.0,
            "barang_keluar": 1.0,
            "avg_keluar_7h": 1.0,
            "kategori": "Roti Kukus",
        },
        horizon=7,
        model=model,
        cfg=cfg,
    )
    assert res_high["predicted_stock"] >= 0.0
    assert res_high["predicted_status"] == "aman"

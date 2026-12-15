"""
forecast.py – Reimplementasi Forecasting Permintaan & Stok ROKKUS
=================================================================
Capstone Asah 2026 | Tim A26-CS159

Menggunakan dataset resmi terbaru di repository:
  - data/data-science/data/raw/transaksi_stok.csv
  - data/data-science/data/raw/stok_awal.csv
  - data/dataset_produk_jadi_final.csv

Pipeline:
  1. Rekonstruksi stok harian per SKU (MASUK menambah, KELUAR mengurangi).
  2. Feature engineering berbasis informasi masa lalu (lag & rolling).
  3. Chronological split (tanpa random split / data leakage).
  4. Perbandingan NaiveForecast, MovingAverage7, RandomForestRegressor,
     dan GradientBoostingRegressor menggunakan MAE, RMSE, dan WAPE.
  5. Menyimpan model terbaik ke models/forecast_model.joblib.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OrdinalEncoder, StandardScaler

logger = logging.getLogger(__name__)

_ML_DIR = Path(__file__).resolve().parent.parent
_REPO_ROOT = _ML_DIR.parent.parent
_DATA_RAW_DIR = _REPO_ROOT / "data" / "data-science" / "data" / "raw"
_TRANSAKSI_PATH = _DATA_RAW_DIR / "transaksi_stok.csv"
_STOK_AWAL_PATH = _DATA_RAW_DIR / "stok_awal.csv"
_PRODUK_FINAL_PATH = _REPO_ROOT / "data" / "dataset_produk_jadi_final.csv"

_FORECAST_MODEL_PATH = _ML_DIR / "models" / "forecast_model.joblib"
_FORECAST_META_PATH = _ML_DIR / "models" / "forecast_metadata.json"

NUMERIC_FEATURES = [
    "stok_saat_ini",
    "barang_masuk",
    "barang_keluar",
    "lag_1_keluar",
    "lag_3_keluar",
    "rolling_mean_3_keluar",
    "rolling_mean_7_keluar",
    "rolling_mean_7_masuk",
    "day_of_week",
]
CATEGORICAL_FEATURES = ["kategori"]
ALL_FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES


def reconstruct_daily_stock() -> pd.DataFrame:
    """Rekonstruksi riwayat stok harian per SKU dari transaksi_stok.csv & stok_awal.csv.

    Asumsi eksplisit: tanggal tanpa transaksi diisi masuk=0, keluar=0.
    """
    trx = pd.read_csv(_TRANSAKSI_PATH)
    awal = pd.read_csv(_STOK_AWAL_PATH)
    if _PRODUK_FINAL_PATH.exists():
        final = pd.read_csv(_PRODUK_FINAL_PATH)
    else:
        alt_final = _REPO_ROOT / "data" / "data-science" / "data" / "processed" / "dataset_produk_jadi_final.csv"
        final = pd.read_csv(alt_final) if alt_final.exists() else pd.DataFrame(columns=["product_id", "min_stock"])

    trx["tanggal"] = pd.to_datetime(trx["tanggal"]).dt.normalize()
    min_date, max_date = trx["tanggal"].min(), trx["tanggal"].max()
    all_dates = pd.date_range(min_date, max_date, freq="D")

    daily_agg = (
        trx.pivot_table(
            index=["product_id", "tanggal"],
            columns="jenis_transaksi",
            values="jumlah",
            aggfunc="sum",
            fill_value=0,
        )
        .reset_index()
    )
    for col in ("MASUK", "KELUAR"):
        if col not in daily_agg.columns:
            daily_agg[col] = 0

    skus = awal[["product_id", "category", "stok_awal"]].merge(
        final[["product_id", "min_stock"]], on="product_id", how="left"
    )
    skus["min_stock"] = skus["min_stock"].fillna(5.0)

    grid = pd.MultiIndex.from_product(
        [skus["product_id"].unique(), all_dates], names=["product_id", "tanggal"]
    ).to_frame(index=False)

    df = grid.merge(skus, on="product_id", how="left").merge(
        daily_agg[["product_id", "tanggal", "MASUK", "KELUAR"]],
        on=["product_id", "tanggal"],
        how="left",
    )
    df["barang_masuk"] = df["MASUK"].fillna(0.0).astype(float)
    df["barang_keluar"] = df["KELUAR"].fillna(0.0).astype(float)
    df = df.sort_values(["product_id", "tanggal"]).reset_index(drop=True)

    # Hitung saldo stok harian kumulatif per SKU
    stok_akhir_list = []
    for _, grp in df.groupby("product_id", sort=False):
        saldo = float(grp["stok_awal"].iloc[0])
        for m, k in zip(grp["barang_masuk"], grp["barang_keluar"]):
            saldo = saldo + float(m) - float(k)
            stok_akhir_list.append(saldo)
    df["stok_saat_ini"] = stok_akhir_list
    df["kategori"] = df["category"].astype(str)
    return df


def build_forecast_features(df_daily: pd.DataFrame) -> Tuple[pd.DataFrame, pd.Series]:
    """Buat fitur lag & rolling hanya dari informasi masa lalu; target = keluar hari t+1."""
    df = df_daily.sort_values(["product_id", "tanggal"]).copy()
    g = df.groupby("product_id", sort=False)

    df["lag_1_keluar"] = g["barang_keluar"].shift(1).fillna(0.0)
    df["lag_3_keluar"] = g["barang_keluar"].shift(3).fillna(0.0)
    df["rolling_mean_3_keluar"] = (
        g["barang_keluar"].transform(lambda s: s.rolling(3, min_periods=1).mean())
    )
    df["rolling_mean_7_keluar"] = (
        g["barang_keluar"].transform(lambda s: s.rolling(7, min_periods=1).mean())
    )
    df["rolling_mean_7_masuk"] = (
        g["barang_masuk"].transform(lambda s: s.rolling(7, min_periods=1).mean())
    )
    df["day_of_week"] = df["tanggal"].dt.day_of_week.astype(float)
    df["target_keluar_h1"] = g["barang_keluar"].shift(-1)

    df = df.dropna(subset=["target_keluar_h1"]).reset_index(drop=True)
    return df, df["target_keluar_h1"].astype(float)


def _compute_wape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    denom = float(np.sum(np.abs(y_true)))
    if denom == 0.0:
        return 0.0
    return float(np.sum(np.abs(y_true - y_pred)) / denom)


def train_and_evaluate_forecast(
    test_days: int = 6,
    model_path: Path | None = None,
    meta_path: Path | None = None,
) -> Dict[str, Any]:
    """Latih dan bandingkan 4 model forecasting pada chronological split."""
    out_model_path = model_path or _FORECAST_MODEL_PATH
    out_meta_path = meta_path or _FORECAST_META_PATH

    trx = pd.read_csv(_TRANSAKSI_PATH)
    df_daily = reconstruct_daily_stock()
    df_feat, y = build_forecast_features(df_daily)

    unique_dates = sorted(df_feat["tanggal"].unique())
    cutoff_date = unique_dates[-test_days]
    train_mask = df_feat["tanggal"] < cutoff_date
    test_mask = df_feat["tanggal"] >= cutoff_date

    X_train = df_feat.loc[train_mask, ALL_FEATURES]
    y_train = y.loc[train_mask].to_numpy()
    X_test = df_feat.loc[test_mask, ALL_FEATURES]
    y_test = y.loc[test_mask].to_numpy()

    results: List[Dict[str, Any]] = []

    # 1. Naive Forecast (barang_keluar hari t)
    naive_pred = np.clip(X_test["barang_keluar"].to_numpy(), 0.0, None)
    results.append({
        "model": "NaiveForecast",
        "mae": round(float(mean_absolute_error(y_test, naive_pred)), 4),
        "rmse": round(float(root_mean_squared_error(y_test, naive_pred)), 4),
        "wape": round(_compute_wape(y_test, naive_pred), 4),
    })

    # 2. Moving Average 7 hari
    ma_pred = np.clip(X_test["rolling_mean_7_keluar"].to_numpy(), 0.0, None)
    results.append({
        "model": "MovingAverage7",
        "mae": round(float(mean_absolute_error(y_test, ma_pred)), 4),
        "rmse": round(float(root_mean_squared_error(y_test, ma_pred)), 4),
        "wape": round(_compute_wape(y_test, ma_pred), 4),
    })

    # 3 & 4. ML Models
    preprocessor = ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_FEATURES),
            (
                "cat",
                OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1),
                CATEGORICAL_FEATURES,
            ),
        ],
        remainder="drop",
    )

    ml_candidates = {
        "RandomForestRegressor": RandomForestRegressor(
            n_estimators=100, max_depth=5, random_state=42
        ),
        "GradientBoostingRegressor": GradientBoostingRegressor(
            n_estimators=80, learning_rate=0.05, max_depth=2, subsample=0.8, random_state=42
        ),
    }

    trained_pipelines: Dict[str, Pipeline] = {}
    for name, est in ml_candidates.items():
        pipe = Pipeline([("preprocessor", preprocessor), ("regressor", est)])
        pipe.fit(X_train, y_train)
        pred = np.clip(pipe.predict(X_test), 0.0, None)
        results.append({
            "model": name,
            "mae": round(float(mean_absolute_error(y_test, pred)), 4),
            "rmse": round(float(root_mean_squared_error(y_test, pred)), 4),
            "wape": round(_compute_wape(y_test, pred), 4),
        })
        trained_pipelines[name] = pipe

    # Simpan model ML terbaik berdasarkan MAE terendah
    best_ml = min(
        [r for r in results if r["model"] in trained_pipelines],
        key=lambda r: r["mae"],
    )
    best_name = best_ml["model"]
    out_model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(trained_pipelines[best_name], out_model_path)

    meta = {
        "dataset_sumber": "data/data-science/data/raw/transaksi_stok.csv",
        "dataset_pendukung": [
            "data/data-science/data/raw/stok_awal.csv",
            "data/dataset_produk_jadi_final.csv",
        ],
        "jumlah_transaksi": int(len(trx)),
        "jumlah_sku": int(df_daily["product_id"].nunique()),
        "rentang_tanggal": {
            "mulai": str(df_daily["tanggal"].min().date()),
            "selesai": str(df_daily["tanggal"].max().date()),
        },
        "features": ALL_FEATURES,
        "target": "target_keluar_h1",
        "chronological_split": {
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
            "cutoff_date": str(pd.Timestamp(cutoff_date).date()),
        },
        "best_ml_model": best_name,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "cutoff_date": str(pd.Timestamp(cutoff_date).date()),
        "results": results,
        "asumsi": [
            "Tanggal tanpa transaksi dianggap memiliki barang_masuk=0 dan barang_keluar=0.",
            "Proyeksi stok horizon h: stok_saat_ini - (prediksi_keluar_harian_t+1 * h), dibatasi minimal 0.",
            "Kebutuhan harian dianggap tetap sepanjang horizon dan barang_masuk_masa_depan=0 (tidak ada jadwal restock).",
        ],
        "evaluasi_langsung": {
            "target": "kebutuhan (barang_keluar) hari berikutnya (t+1)",
            "periode_data": "30 hari transaksi (2026-09-01 s/d 2026-09-30)",
        },
        "keterbatasan": (
            "Dataset evaluasi hanya mencakup 30 hari transaksi dengan data sparse. Evaluasi langsung "
            "(MAE/RMSE/WAPE) hanya dilakukan untuk target kebutuhan hari berikutnya (t+1). Horizon 7, 14, dan "
            "30 hari adalah PROYEKSI berbasis asumsi, bukan hasil evaluasi langsung per horizon, sehingga "
            "belum tervalidasi dan harus diperlakukan sebagai estimasi; ketidakpastiannya membesar seiring horizon."
        ),
    }
    out_meta_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    return meta


def train_forecast_model(horizon: int = 7) -> Pipeline:
    """Wrapper kompatibel untuk melatih ulang dan mengembalikan model terbaik."""
    train_and_evaluate_forecast()
    return joblib.load(_FORECAST_MODEL_PATH)


def load_forecast_model() -> Pipeline:
    """Muat pipeline forecasting tersimpan dari disk."""
    if not _FORECAST_MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model forecasting belum ditemukan di {_FORECAST_MODEL_PATH}"
        )
    return joblib.load(_FORECAST_MODEL_PATH)


def predict_future_stock(
    item: Dict[str, Any], horizon: int, model: Pipeline, cfg: dict
) -> Dict[str, Any]:
    """Prediksi permintaan harian dengan model ML lalu estimasi stok masa depan.

    Rumus: Stok masa depan = max(0.0, stok_saat_ini + 0 - pred_keluar_harian * horizon)
    (Asumsi barang masuk masa depan = 0 karena tidak ada jadwal masuk).

    KETERBATASAN: model hanya dievaluasi langsung untuk kebutuhan hari berikutnya (t+1)
    pada 30 hari data transaksi. Untuk horizon > 1 hasil ini adalah PROYEKSI
    (kebutuhan harian dianggap tetap), bukan prediksi yang tervalidasi per horizon.
    """
    stok_saat_ini = float(item.get("stok_saat_ini", 0.0))
    batas_minimum = float(item.get("batas_minimum", 0.0))
    barang_masuk = float(item.get("barang_masuk", 0.0))
    barang_keluar = float(item.get("barang_keluar", 0.0))
    avg_keluar_7h = float(item.get("avg_keluar_7h", barang_keluar))
    total_masuk_7h = float(item.get("total_masuk_7h", barang_masuk * 7.0))

    row = {
        "stok_saat_ini": stok_saat_ini,
        "barang_masuk": barang_masuk,
        "barang_keluar": barang_keluar,
        "lag_1_keluar": float(item.get("lag_1_keluar", barang_keluar)),
        "lag_3_keluar": float(item.get("lag_3_keluar", avg_keluar_7h)),
        "rolling_mean_3_keluar": float(item.get("rolling_mean_3_keluar", avg_keluar_7h)),
        "rolling_mean_7_keluar": avg_keluar_7h,
        "rolling_mean_7_masuk": total_masuk_7h / 7.0,
        "day_of_week": float(item.get("day_of_week", 0.0)),
        "kategori": str(item.get("kategori", "unknown")),
    }
    X_in = pd.DataFrame([row], columns=ALL_FEATURES)
    pred_keluar_harian = max(0.0, float(model.predict(X_in)[0]))
    pred_stock = max(0.0, stok_saat_ini - pred_keluar_harian * float(horizon))

    if pred_stock == 0.0:
        status = "habis"
    elif pred_stock <= batas_minimum:
        status = "menipis"
    else:
        status = "aman"

    return {
        "predicted_stock": round(pred_stock, 2),
        "predicted_status": status,
    }

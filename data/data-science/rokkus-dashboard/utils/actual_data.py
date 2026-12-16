from pathlib import Path
import pandas as pd
import streamlit as st

ROOT = Path(__file__).resolve().parents[2]
ACTUAL = ROOT / "revisi-data-bahan-baku" / "02_DATA_OPERASIONAL_AKTUAL"

def load_actual():
    return {
        "keluar": pd.read_csv(ACTUAL / "01_barang_keluar_aktual_2026-12-07.csv"),
        "pembelian": pd.read_csv(ACTUAL / "02_pembelian_tambahan_aktual_2026-12-07.csv"),
        "stok": pd.read_csv(ACTUAL / "03_snapshot_stok_item_lain_2026-12-07.csv"),
        "ringkasan": pd.read_csv(ACTUAL / "04_ringkasan_penjualan_keuangan_2026-12-07.csv"),
    }

def metric(df, name):
    row = df[df["metrik"] == name]
    return row.iloc[0]["nilai"] if not row.empty else None

def render_actual_summary():
    d = load_actual()
    r = d["ringkasan"]
    cols = st.columns(4)
    items = [
        ("Roti dibawa", metric(r, "Roti dibawa"), "pcs"),
        ("Roti terjual", metric(r, "Roti terjual"), "pcs"),
        ("Cash", metric(r, "Uang cash"), "Rp"),
        ("Transfer", metric(r, "Transfer"), "Rp"),
    ]
    for col, (label, value, unit) in zip(cols, items):
        shown = "Belum tersedia" if pd.isna(value) or value is None else (
            f"Rp{value:,.0f}" if unit == "Rp" else f"{value:,.0f} {unit}"
        )
        col.metric(label, shown)
    st.caption("Sumber: catatan operasional UMKM, 7 Desember 2026.")
    return d

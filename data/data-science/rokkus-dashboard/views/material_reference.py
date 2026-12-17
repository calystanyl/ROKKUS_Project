import pandas as pd
import streamlit as st
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "referensi_produk_bahan_baku_publik_346.csv"

@st.cache_data
def load_references():
    return pd.read_csv(DATA_PATH, dtype=str).fillna("")

def render():
    st.title("Referensi Publik Bahan Baku")
    st.caption("Katalog kandidat publik untuk mencocokkan nama bahan baku, merek, varian, barcode, dan sumber.")

    st.warning(
        "Referensi ini bukan bukti bahwa produk/merek tertentu digunakan ROKKUS. "
        "Data ini tidak berisi stok atau transaksi. Angka stok dan transaksi dashboard tetap berasal dari dataset operasional/simulasi yang terpisah. "
        "BB001 (Roti Kukus Hijau Polos) belum memiliki kandidat aktif yang cocok; record yang tidak cocok tidak dimasukkan ke katalog kandidat."
    )

    df = load_references()
    c1, c2, c3 = st.columns(3)
    c1.metric("Kandidat referensi", f"{len(df):,}")
    c2.metric("ID dengan kandidat aktif", str(df["id_bahan_baku_rokkus"].nunique()))
    c3.metric("Merek kosong", str((df["merek"].str.strip() == "").sum()))

    f1, f2, f3 = st.columns([1.2, 1, 1])
    with f1:
        query = st.text_input("Cari nama bahan, produk, merek, atau barcode")
    with f2:
        materials = ["Semua"] + sorted(df["id_bahan_baku_rokkus"].unique().tolist())
        material = st.selectbox("ID bahan baku", materials)
    with f3:
        statuses = ["Semua"] + sorted(df["status_keputusan_final"].unique().tolist())
        status = st.selectbox("Status kandidat", statuses)

    filtered = df.copy()
    if material != "Semua":
        filtered = filtered[filtered["id_bahan_baku_rokkus"] == material]
    if status != "Semua":
        filtered = filtered[filtered["status_keputusan_final"] == status]
    if query.strip():
        mask = filtered.apply(
            lambda row: query.lower() in " ".join(row.astype(str)).lower(), axis=1
        )
        filtered = filtered[mask]

    st.caption(f"Menampilkan {len(filtered)} dari {len(df)} kandidat.")
    show_cols = [
        "id_bahan_baku_rokkus", "nama_bahan_baku_rokkus",
        "nama_produk_publik", "merek", "barcode", "sumber_dataset",
        "status_keputusan_final", "status_penggunaan_di_ROKKUS", "url_produk",
    ]
    st.dataframe(filtered[show_cols], use_container_width=True, hide_index=True, height=560)
    st.download_button(
        "Unduh hasil filter CSV",
        filtered.to_csv(index=False).encode("utf-8-sig"),
        "referensi_bahan_baku_rokkus_filter.csv",
        "text/csv",
    )

render()

import streamlit as st
import pandas as pd
from utils.actual_data import load_actual, render_actual_summary

def render():
    st.title("Raw Material Monitoring")
    st.caption("Catatan operasional aktual UMKM — 7 Desember 2026.")
    d = load_actual()

    st.subheader("Snapshot stok aktual")
    st.dataframe(d["stok"], use_container_width=True, hide_index=True)

    st.subheader("Barang keluar aktual")
    st.dataframe(d["keluar"], use_container_width=True, hide_index=True)

    st.subheader("Pembelian tambahan aktual")
    st.dataframe(d["pembelian"], use_container_width=True, hide_index=True)

    st.warning(
        "Jumlah stok atau pembelian yang tidak dicatat tetap ditampilkan kosong. "
        "Nama item yang belum terpetakan tidak otomatis dimasukkan ke lima bahan baku terkonfirmasi."
    )

    st.download_button(
        "Unduh snapshot stok aktual CSV",
        d["stok"].to_csv(index=False).encode("utf-8-sig"),
        "snapshot_stok_aktual_2026-12-07.csv",
        "text/csv"
    )

render()

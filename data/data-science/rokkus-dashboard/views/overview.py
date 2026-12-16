import streamlit as st
from utils.actual_data import render_actual_summary

def render():
    st.title("Overview ROKKUS")
    st.caption("Ringkasan operasional aktual — 7 Desember 2026.")
    render_actual_summary()
    st.info(
        "Grafik stok historis dan analisis produk pada halaman lain masih menggunakan "
        "dataset simulasi September 2026. Grafik tersebut bukan catatan stok aktual."
    )

render()

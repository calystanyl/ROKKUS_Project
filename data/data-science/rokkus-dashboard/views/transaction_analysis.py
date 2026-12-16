import streamlit as st
import pandas as pd
from utils import data as D
from utils import insights as I
from utils import ui
from utils.state import get_core

def render():
    _, _, trans = get_core()
    st.title("Transaction Analysis")
    st.warning(
        "Data transaksi pada halaman ini merupakan simulasi. "
        "Belum tersedia data transaksi produk historis aktual yang lengkap."
    )
    st.caption(f"{len(trans)} baris transaksi simulasi.")

    dmin, dmax = trans["tanggal"].min().date(), trans["tanggal"].max().date()
    with st.container(border=True):
        c1, c2, c3 = st.columns([1.1, 1.6, 1])
        rng = c1.date_input("Rentang tanggal", value=(dmin, dmax), min_value=dmin, max_value=dmax)
        prods = c2.multiselect("Produk", sorted(trans["product_name"].unique()))
        kinds = c3.multiselect("Jenis transaksi", ["MASUK", "KELUAR"], default=["MASUK", "KELUAR"])

    if not isinstance(rng, (tuple, list)) or len(rng) != 2:
        return
    df = trans[(trans["tanggal"].dt.date >= rng[0]) & (trans["tanggal"].dt.date <= rng[1])]
    if prods:
        df = df[df["product_name"].isin(prods)]
    df = df[df["jenis_transaksi"].isin(kinds)]

    m = df[df["jenis_transaksi"] == "MASUK"]
    k = df[df["jenis_transaksi"] == "KELUAR"]
    ui.kpi_row([
        ui.kpi("Transaksi MASUK", ui.fmt(len(m)), "simulasi", "in"),
        ui.kpi("Transaksi KELUAR", ui.fmt(len(k)), "simulasi", "out"),
        ui.kpi("Kuantitas Masuk", ui.fmt(m["jumlah"].sum()), "unit simulasi", "in"),
        ui.kpi("Kuantitas Keluar", ui.fmt(k["jumlah"].sum()), "unit simulasi", "out"),
    ])
    if df.empty:
        st.info("Tidak ada transaksi yang cocok dengan filter.")
        return

    daily = df.assign(Tanggal=df["tanggal"].dt.normalize()).groupby(
        ["Tanggal", "jenis_transaksi"], as_index=False
    )["jumlah"].sum()
    st.subheader("Tren transaksi simulasi")
    st.line_chart(daily, x="Tanggal", y="jumlah", color="jenis_transaksi")

    st.subheader("Data transaksi simulasi")
    st.dataframe(df, use_container_width=True, hide_index=True)
    st.download_button(
        "Unduh transaksi simulasi CSV",
        df.to_csv(index=False).encode("utf-8-sig"),
        "transaksi_simulasi_rokkus.csv",
        "text/csv"
    )

render()

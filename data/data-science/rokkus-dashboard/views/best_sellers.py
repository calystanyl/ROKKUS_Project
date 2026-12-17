import plotly.express as px
import streamlit as st

from utils import analytics as A
from utils import ui
from utils.state import get_core


def render():
    _, master, _ = get_core()
    ui.page_header("Analisis Produk Terlaris", "Peringkat produk berdasarkan stok KELUAR (proxy penjualan).", tag=f"{len(master)} produk")
    ui.notice("Dataset tidak memiliki kolom penjualan; stok KELUAR dipakai sebagai proxy. Nilai = harga x unit keluar (estimasi). Data sintetis.")

    with st.container(border=True):
        c1, c2 = st.columns([1, 1.6])
        top_n = c1.slider("Jumlah produk teratas", 3, min(20, max(3, len(master))), min(10, len(master)), key="bs_n")
        cats = c2.multiselect("Kategori", sorted(master["category"].unique()), key="bs_cat", placeholder="Semua kategori")

    top = A.best_sellers(master, top_n, cats)
    if top.empty:
        ui.notice("Tidak ada produk pada filter ini.", "warn")
        return

    ui.kpi_row([
        ui.kpi("Produk Terlaris", top.iloc[0]["product_name"], f"{ui.fmt(top.iloc[0]['total_keluar'])} unit keluar", "out", "gold"),
        ui.kpi("Unit Keluar (Top)", ui.fmt(top["total_keluar"].sum()), f"{top['share'].sum():.0%} dari total terfilter", "in"),
        ui.kpi("Estimasi Nilai (Top)", "Rp " + ui.fmt(top["est_nilai"].sum()), "harga x unit keluar", "layers"),
    ])

    a, b = st.columns([1.5, 1])
    with a:
        with st.container(border=True):
            ui.section(f"Top {len(top)} Produk", "total unit keluar")
            g = top.sort_values("total_keluar")
            fig = px.bar(g, x="total_keluar", y="product_name", orientation="h", text="total_keluar", color="category",
                         labels={"product_name": "", "total_keluar": "Unit keluar", "category": "Kategori"})
            fig.update_traces(textposition="outside", cliponaxis=False)
            ui.show_chart(ui.style_fig(fig, max(340, 30 * len(g))))
    with b:
        with st.container(border=True):
            ui.section("Keluar per Kategori", "seluruh produk")
            fig = px.bar(A.category_outflow(master), x="category", y="total_keluar", text="total_keluar", labels={"category": "", "total_keluar": "Unit keluar"})
            fig.update_traces(marker_color=ui.GOLD, textposition="outside", cliponaxis=False)
            ui.show_chart(ui.style_fig(fig, 340, legend=False))

    ui.section("Tabel Peringkat")
    view = top.assign(share=(top["share"] * 100).round(1)).rename(columns={
        "product_id": "ID", "product_name": "Produk", "category": "Kategori", "price": "Harga",
        "total_keluar": "Unit Keluar", "share": "Porsi (%)", "est_nilai": "Estimasi Nilai"})
    view.insert(0, "Peringkat", range(1, len(view) + 1))
    st.dataframe(view, use_container_width=True, hide_index=True)


render()

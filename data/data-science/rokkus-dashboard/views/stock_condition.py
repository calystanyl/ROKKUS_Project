import html

import plotly.express as px
import streamlit as st

from utils import analytics as A
from utils import ui
from utils.data import STATUS_ORDER, status_counts
from utils.state import get_core


def render():
    _, master, _ = get_core()
    ui.page_header("Visualisasi Kondisi Stok", "Sebaran status stok produk jadi dan produk yang perlu perhatian.",
                   tag=f"{len(master)} produk")
    ui.notice("Data sintetis (simulasi). Status: Empty = 0, Low = 1-5, Safe = lebih dari 5 unit.")

    sc = status_counts(master)
    ui.kpi_row([
        ui.kpi("Safe", ui.fmt(sc["Safe"]), "stok > 5", "ok"),
        ui.kpi("Low", ui.fmt(sc["Low"]), "stok 1-5", "warn", "gold"),
        ui.kpi("Empty", ui.fmt(sc["Empty"]), "stok 0", "x", "clay"),
        ui.kpi("Stok Akhir Total", ui.fmt(master["stok_akhir"].sum()), "unit, semua produk", "layers"),
    ])

    a, b = st.columns([1, 1.4])
    with a:
        with st.container(border=True):
            ui.section("Distribusi Status", "jumlah produk")
            d = [{"Status": s, "Produk": sc[s]} for s in STATUS_ORDER]
            fig = px.pie(d, names="Status", values="Produk", hole=0.6, color="Status", color_discrete_map=ui.STATUS_COLORS)
            ui.show_chart(ui.style_fig(fig, 340))
    with b:
        with st.container(border=True):
            ui.section("Status per Kategori", "jumlah produk")
            g = A.status_by_category(master).reset_index().melt(id_vars="category", var_name="Status", value_name="Produk")
            fig = px.bar(g, x="category", y="Produk", color="Status", barmode="stack", color_discrete_map=ui.STATUS_COLORS,
                         category_orders={"Status": STATUS_ORDER}, labels={"category": ""})
            ui.show_chart(ui.style_fig(fig, 340))

    with st.container(border=True):
        ui.section("Stok Akhir terhadap Min Stock", "rasio 1,0 = tepat di batas minimum")
        r = A.stock_ratio(master)
        if r.empty:
            ui.notice("Tidak ada produk dengan min_stock > 0.", "warn")
        else:
            fig = px.bar(r, x="rasio", y="product_name", orientation="h", color="status_stok", color_discrete_map=ui.STATUS_COLORS,
                         category_orders={"status_stok": STATUS_ORDER}, labels={"product_name": "", "rasio": "Rasio", "status_stok": "Status"},
                         hover_data={"stok_akhir": True, "min_stock": True})
            fig.add_vline(x=1, line_dash="dash", line_color=ui.FOREST)
            ui.show_chart(ui.style_fig(fig, max(360, 22 * len(r))))

    att = A.attention_list(master)
    ui.section("Produk yang Perlu Perhatian", f"{len(att)} produk Low / Empty")
    if att.empty:
        ui.notice("Tidak ada produk berstatus Low atau Empty.")
    else:
        st.markdown(f'<div class="insight"><span class="dot"></span><span>{html.escape(f"{len(att)} dari {len(master)} produk berstatus Low atau Empty ({len(att) / len(master):.0%}).")}</span></div>',
                    unsafe_allow_html=True)
        ui.html_table(att.rename(columns={"product_id": "ID", "product_name": "Produk", "category": "Kategori",
                                          "stok_akhir": "Stok Akhir", "min_stock": "Min Stock", "status_stok": "Status"}),
                      badge_col="Status")


render()

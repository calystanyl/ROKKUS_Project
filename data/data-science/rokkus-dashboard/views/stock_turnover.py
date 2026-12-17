import plotly.express as px
import streamlit as st

from utils import analytics as A
from utils import ui
from utils.state import get_core

COLORS = {"Cepat": "#5E8C6A", "Sedang": "#D1A83A", "Lambat": "#B5523B", "Tidak bergerak": "#6B7A6F"}


def render():
    _, master, trans = get_core()
    days = A.period_days(trans)
    ui.page_header("Analisis Perputaran Stok", "Seberapa cepat stok produk berputar selama periode data.", tag=f"{days} hari")
    ui.notice(f"Rasio = unit keluar / rata-rata stok ((awal + akhir) / 2). Cepat >= {A.TURNOVER_FAST:g}, Sedang {A.TURNOVER_SLOW:g}-{A.TURNOVER_FAST:g}, "
              f"Lambat < {A.TURNOVER_SLOW:g}. Ambang adalah konvensi sederhana. Data sintetis.")

    t = A.turnover_table(master, days)
    vc = t["kecepatan"].value_counts()
    ui.kpi_row([
        ui.kpi("Cepat", str(int(vc.get("Cepat", 0))), "produk", "ok"),
        ui.kpi("Sedang", str(int(vc.get("Sedang", 0))), "produk", "warn", "gold"),
        ui.kpi("Lambat", str(int(vc.get("Lambat", 0))), "produk", "x", "clay"),
        ui.kpi("Tidak Bergerak", str(int(vc.get("Tidak bergerak", 0))), "tanpa unit keluar", "box"),
    ])

    valid = t.dropna(subset=["rasio"])
    with st.container(border=True):
        ui.section("Rasio Perputaran per Produk", "garis putus-putus = batas Cepat dan Lambat")
        if valid.empty:
            ui.notice("Rasio tidak dapat dihitung (rata-rata stok 0 untuk semua produk).", "warn")
        else:
            g = valid.sort_values("rasio")
            fig = px.bar(g, x="rasio", y="product_name", orientation="h", color="kecepatan", color_discrete_map=COLORS,
                         category_orders={"kecepatan": A.TURNOVER_ORDER}, labels={"product_name": "", "rasio": "Rasio", "kecepatan": "Kecepatan"},
                         hover_data={"total_keluar": True, "rata_stok": True})
            fig.add_vline(x=A.TURNOVER_SLOW, line_dash="dash", line_color=ui.MUTED)
            fig.add_vline(x=A.TURNOVER_FAST, line_dash="dash", line_color=ui.FOREST)
            ui.show_chart(ui.style_fig(fig, max(360, 22 * len(g))))

    n_nan = int(t["rasio"].isna().sum())
    if n_nan:
        st.caption(f"{n_nan} produk tidak ditampilkan di grafik karena rata-rata stok 0 (rasio tidak terdefinisi).")

    ui.section("Tabel Perputaran", "hari bertahan = stok akhir / rata-rata unit keluar per hari")
    st.dataframe(t.rename(columns={"product_id": "ID", "product_name": "Produk", "category": "Kategori", "stok_awal": "Stok Awal",
                                   "stok_akhir": "Stok Akhir", "total_keluar": "Unit Keluar", "rata_stok": "Rata-rata Stok",
                                   "rasio": "Rasio", "hari_bertahan": "Hari Bertahan", "kecepatan": "Kecepatan"}),
                 use_container_width=True, hide_index=True, height=420)


render()

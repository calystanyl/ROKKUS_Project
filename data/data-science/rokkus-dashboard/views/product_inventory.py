import plotly.express as px
import streamlit as st

from utils import data as D
from utils import ui
from utils.state import get_core

SORTS = {
    "Stok akhir: terendah ke tertinggi": ("stok_akhir", True),
    "Stok akhir: tertinggi ke terendah": ("stok_akhir", False),
    "Nama produk: A–Z": ("product_name", True),
    "Harga: termurah ke termahal": ("price", True),
    "Harga: termahal ke termurah": ("price", False),
    "Total keluar: terbanyak": ("total_keluar", False),
}

DISPLAY = {
    "product_id": "ID", "product_name": "Produk", "category": "Kategori", "price": "Harga",
    "stok_awal": "Stok Awal", "total_masuk": "Masuk", "total_keluar": "Keluar",
    "stok_akhir": "Stok Akhir", "min_stock": "Min Stock (info)", "status_stok": "Status",
}


def render():
    _, master, _ = get_core()
    ui.page_header("Product Inventory", "Detail seluruh produk jadi: harga, pergerakan stok, batas minimum, dan status stok.",
                   tag=f"{len(master)} produk")
    ui.notice("Status stok memakai aturan batas tetap: Empty = stok akhir 0, Low = 1–5, Safe = lebih dari 5. "
              "Kolom Min Stock hanya informasi batas minimum per produk dan tidak dipakai untuk menentukan status.")

    with st.container(border=True):
        c1, c2, c3, c4 = st.columns([1.3, 1.2, 1.2, 1.3])
        q = c1.text_input("Cari nama produk atau ID", placeholder="mis. Srikaya atau PR007", key="inv_q")
        cats = c2.multiselect("Kategori", sorted(master["category"].unique()), key="inv_cat", placeholder="Semua kategori")
        stats = c3.multiselect("Status stok", D.STATUS_ORDER, key="inv_status", placeholder="Semua status")
        sort_label = c4.selectbox("Urutkan", list(SORTS), key="inv_sort")

    df = master
    if q.strip():
        key = q.strip().lower()
        df = df[df["product_name"].str.lower().str.contains(key, regex=False) | df["product_id"].str.lower().str.contains(key, regex=False)]
    if cats:
        df = df[df["category"].isin(cats)]
    if stats:
        df = df[df["status_stok"].isin(stats)]
    col, asc = SORTS[sort_label]
    df = df.sort_values([col, "product_name"], ascending=[asc, True])

    sc = D.status_counts(df) if len(df) else {s: 0 for s in D.STATUS_ORDER}
    ui.kpi_row([
        ui.kpi("Produk Ditampilkan", f"{len(df)} / {len(master)}", "sesuai filter", "list"),
        ui.kpi("Stok Akhir (terfilter)", ui.fmt(df["stok_akhir"].sum()) if len(df) else "0", "unit", "layers"),
        ui.kpi("Low", str(sc["Low"]), "dalam hasil filter", "warn", "gold"),
        ui.kpi("Empty", str(sc["Empty"]), "dalam hasil filter", "x", "clay"),
    ])

    if df.empty:
        ui.notice("Tidak ada produk yang cocok dengan filter. Ubah kata kunci atau pilihan filter.", "warn")
        return

    # Wajib DS: kondisi stok dan ranking produk terlaris
    left, right = st.columns(2)
    with left:
        with st.container(border=True):
            ui.section("Visualisasi Kondisi Stok", "jumlah produk per status")
            status_df = (df["status_stok"].value_counts().reindex(D.STATUS_ORDER, fill_value=0)
                         .rename_axis("Status").reset_index(name="Jumlah Produk"))
            fig = px.bar(status_df, x="Status", y="Jumlah Produk", color="Status", text="Jumlah Produk",
                         color_discrete_map=ui.STATUS_COLORS)
            fig.update_traces(textposition="outside", cliponaxis=False)
            ui.show_chart(ui.style_fig(fig, 330, legend=False))
    with right:
        with st.container(border=True):
            ui.section("Analisis Produk Terlaris", "berdasarkan total unit keluar")
            top = df.sort_values("total_keluar", ascending=False).head(10).sort_values("total_keluar")
            fig = px.bar(top, x="total_keluar", y="product_name", orientation="h", text="total_keluar",
                         labels={"total_keluar":"Jumlah terjual (unit)", "product_name":"Produk"})
            fig.update_traces(marker_color=ui.GOLD, textposition="outside", cliponaxis=False)
            ui.show_chart(ui.style_fig(fig, 380, legend=False))

    with st.container(border=True):
        ui.section("Analisis Perputaran Stok", "proxy periode = total keluar ÷ rata-rata stok awal dan akhir")
        turnover = df.copy()
        avg_stock = (turnover["stok_awal"] + turnover["stok_akhir"]) / 2
        turnover["Rasio Perputaran"] = (turnover["total_keluar"] / avg_stock.where(avg_stock > 0)).fillna(0)
        turnover["Kategori Pergerakan"] = turnover["Rasio Perputaran"].apply(
            lambda x: "Fast-moving" if x >= 1 else "Slow-moving")
        fast = int((turnover["Kategori Pergerakan"] == "Fast-moving").sum())
        slow = int((turnover["Kategori Pergerakan"] == "Slow-moving").sum())
        st.caption(f"Fast-moving: {fast} produk · Slow-moving: {slow} produk. Kategori dihitung dengan ambang rasio 1,0; interpretasikan sebagai estimasi periode, bukan standar industri.")
        tleft, tright = st.columns(2)
        with tleft:
            fig = px.bar(turnover.sort_values("Rasio Perputaran").tail(12), x="Rasio Perputaran", y="product_name",
                         orientation="h", color="Kategori Pergerakan",
                         color_discrete_map={"Fast-moving":ui.FLOW_COLORS["KELUAR"],"Slow-moving":ui.SAGE},
                         labels={"product_name":"Produk"})
            ui.show_chart(ui.style_fig(fig, 390))
        with tright:
            dist = turnover["Kategori Pergerakan"].value_counts().rename_axis("Kategori").reset_index(name="Jumlah Produk")
            fig = px.pie(dist, names="Kategori", values="Jumlah Produk", hole=.58,
                         color="Kategori", color_discrete_map={"Fast-moving":ui.FLOW_COLORS["KELUAR"],"Slow-moving":ui.SAGE})
            ui.show_chart(ui.style_fig(fig, 390))

    view = df[list(DISPLAY)].rename(columns=DISPLAY).reset_index(drop=True)
    styled = ui.style_status(view, "Status").format({
        "Harga": lambda v: f"Rp {v:,.0f}".replace(",", "."),
        "Min Stock (info)": lambda v: "-" if v != v else f"{v:,.0f}",
    })
    st.dataframe(styled, use_container_width=True, hide_index=True, height=min(740, 38 * (len(view) + 1) + 3))
    st.caption("Klik judul kolom pada tabel untuk mengurutkan.")
    st.download_button("Unduh data terfilter (CSV)", df.to_csv(index=False).encode("utf-8"), "produk_terfilter_rokkus.csv", "text/csv")


render()

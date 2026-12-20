
import html

import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from utils import data as D
from utils import insights as I
from utils import ui
from utils.state import get_core, overrides


def render():
    data, master, trans = get_core()

    # Ringkasan data
    t = D.totals(master)
    sc = D.status_counts(master)
    n = len(master)

    period = (
        f"{trans['tanggal'].min():%d %b %Y} – "
        f"{trans['tanggal'].max():%d %b %Y}"
    )

    # Header halaman
    ui.page_header(
        "Overview Stok ROKKUS",
        "Ringkasan kondisi stok produk jadi, pergerakan stok masuk dan keluar, "
        "serta produk yang perlu perhatian.",
        tag=f"Periode {period}",
    )

    # Informasi sumber data aktif
    active_overrides = overrides()

    if active_overrides:
        uploaded_files = ", ".join(
            item["filename"] for item in active_overrides.values()
        )
        ui.notice(
            f"Dashboard menggunakan data unggahan: {uploaded_files}. "
            "Seluruh visualisasi dihitung dari data yang sedang aktif.",
            "ok",
        )
    
    elif D.live_database_status():
        ui.notice(
            "Sumber data: PostgreSQL ROKKUS. "
            "Data stok produk dan transaksi dibaca langsung dari database. "
            "Data bahan baku masih menggunakan dataset terpisah.",
            "ok",
        )
    else:
        ui.notice(
            "Dashboard menggunakan dataset bawaan (data sintetis/dummy). "
            "Unggah CSV melalui Data Explorer untuk menggunakan data lainnya.",
            "warn",
        )


    # KPI baris pertama
    ui.kpi_row([
        ui.kpi(
            "Total Produk",
            ui.fmt(n),
            f"{master['category'].nunique()} kategori",
            "box",
        ),
        ui.kpi(
            "Stok Awal",
            ui.fmt(t["stok_awal"]),
            "unit, awal periode",
            "archive",
        ),
        ui.kpi(
            "Stok Masuk",
            ui.fmt(t["total_masuk"]),
            "unit selama periode",
            "in",
        ),
        ui.kpi(
            "Stok Keluar",
            ui.fmt(t["total_keluar"]),
            "unit selama periode",
            "out",
        ),
    ])

    # KPI baris kedua
    ui.kpi_row([
        ui.kpi(
            "Stok Akhir",
            ui.fmt(t["stok_akhir"]),
            "awal + masuk − keluar",
            "layers",
        ),
        ui.kpi(
            "Produk Safe",
            str(sc["Safe"]),
            f"{sc['Safe'] / n:.0%} dari produk · stok > 5",
            "ok",
        ),
        ui.kpi(
            "Produk Low",
            str(sc["Low"]),
            f"{sc['Low'] / n:.0%} dari produk · stok 1–5",
            "warn",
            "gold",
        ),
        ui.kpi(
            "Produk Empty",
            str(sc["Empty"]),
            f"{sc['Empty'] / n:.0%} dari produk · stok 0",
            "x",
            "clay",
        ),
    ])

    # Grafik distribusi status dan pergerakan stok
    left, right = st.columns([1, 1.25])

    with left:
        with st.container(border=True):
            ui.section(
                "Distribusi Status Stok",
                "Safe / Low / Empty",
            )

            dist = [
                (status, count)
                for status, count in sc.items()
                if count > 0
            ]

            fig = go.Figure(
                go.Pie(
                    labels=[status for status, _ in dist],
                    values=[count for _, count in dist],
                    hole=0.64,
                    sort=False,
                    marker=dict(
                        colors=[
                            ui.STATUS_COLORS[status]
                            for status, _ in dist
                        ],
                        line=dict(color="white", width=3),
                    ),
                    textinfo="value",
                    hovertemplate=(
                        "%{label}: %{value} produk "
                        "(%{percent})<extra></extra>"
                    ),
                )
            )

            fig.add_annotation(
                text=(
                    f"<b>{n}</b><br>"
                    '<span style="font-size:12px;color:#6B7A6F">'
                    "produk</span>"
                ),
                showarrow=False,
                font=dict(size=26, color=ui.FOREST),
            )

            ui.show_chart(ui.style_fig(fig, 340))

    with right:
        with st.container(border=True):
            ui.section(
                "Stok Masuk vs Keluar per Kategori",
                "unit selama periode",
            )

            cat = master.groupby(
                "category",
                as_index=False,
            )[["total_masuk", "total_keluar"]].sum()

            cat = cat.melt(
                id_vars="category",
                var_name="Arus",
                value_name="Unit",
            )

            cat["Arus"] = cat["Arus"].map({
                "total_masuk": "MASUK",
                "total_keluar": "KELUAR",
            })

            fig = px.bar(
                cat,
                x="category",
                y="Unit",
                color="Arus",
                barmode="group",
                text="Unit",
                color_discrete_map=ui.FLOW_COLORS,
                labels={"category": "Kategori"},
            )

            fig.update_traces(
                textposition="outside",
                cliponaxis=False,
            )

            ui.show_chart(ui.style_fig(fig, 340))

    # Grafik stok akhir per produk
    with st.container(border=True):
        ui.section(
            "Stok Akhir per Produk",
            "diurutkan dari terendah; warna = status stok",
        )

        ordered = master.sort_values(
            ["stok_akhir", "product_name"]
        )

        fig = px.bar(
            ordered,
            x="product_name",
            y="stok_akhir",
            color="status_stok",
            category_orders={
                "status_stok": D.STATUS_ORDER,
            },
            color_discrete_map=ui.STATUS_COLORS,
            hover_data={
                "product_id": True,
                "category": True,
                "status_stok": False,
            },
            labels={
                "product_name": "Produk",
                "stok_akhir": "Stok akhir (unit)",
                "status_stok": "Status",
            },
        )

        fig.update_xaxes(tickangle=-45)

        ui.show_chart(ui.style_fig(fig, 420))

    # Ringkasan insight dan stock alerts
    c1, c2 = st.columns([1, 1.1])

    with c1:
        with st.container(border=True):
            ui.section(
                "Ringkasan Insight",
                "dihitung otomatis dari data",
            )

            for line in I.overview_insights(master, trans):
                st.markdown(
                    '<div class="insight">'
                    '<span class="dot"></span>'
                    f"<span>{html.escape(line)}</span>"
                    "</div>",
                    unsafe_allow_html=True,
                )

    with c2:
        with st.container(border=True):
            ui.section(
                "Stock Alerts",
                "produk berstatus Low dan Empty",
            )

            alerts = master[
                master["status_stok"].isin(["Low", "Empty"])
            ].copy()

            if alerts.empty:
                ui.notice(
                    "Tidak ada produk berstatus Low atau Empty.",
                    "ok",
                )
            else:
                alerts["_o"] = alerts["status_stok"].map({
                    "Empty": 0,
                    "Low": 1,
                })

                alerts = alerts.sort_values(
                    ["_o", "stok_akhir", "product_name"]
                )

                view = alerts[
                    [
                        "product_id",
                        "product_name",
                        "category",
                        "stok_akhir",
                        "status_stok",
                    ]
                ]

                view.columns = [
                    "ID",
                    "Produk",
                    "Kategori",
                    "Stok Akhir",
                    "Status",
                ]

                ui.html_table(
                    view,
                    badge_col="Status",
                )

                st.download_button(
                    "Unduh daftar alert (CSV)",
                    alerts.drop(columns="_o")
                    .to_csv(index=False)
                    .encode("utf-8"),
                    "stock_alerts_rokkus.csv",
                    "text/csv",
                )


render()

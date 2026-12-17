
import html

import plotly.express as px
import streamlit as st

from utils import insights as I
from utils import ui
from utils import data as D
from utils.state import get_core, overrides


def _top_chart(df, by_count: bool):
    k = df[df["jenis_transaksi"] == "KELUAR"]

    if k.empty:
        ui.notice(
            "Tidak ada transaksi KELUAR pada filter saat ini.",
            "warn",
        )
        return

    if by_count:
        g = (
            k.groupby("product_name")
            .size()
            .rename("Transaksi")
            .reset_index()
        )
        val, label = "Transaksi", "Jumlah transaksi KELUAR"
    else:
        g = (
            k.groupby("product_name")["jumlah"]
            .sum()
            .rename("Kuantitas")
            .reset_index()
        )
        val, label = "Kuantitas", "Kuantitas KELUAR (unit)"

    g = (
        g.sort_values(
            [val, "product_name"],
            ascending=[False, True],
        )
        .head(10)
        .sort_values(val)
    )

    fig = px.bar(
        g,
        x=val,
        y="product_name",
        orientation="h",
        text=val,
        labels={"product_name": "", val: label},
    )

    fig.update_traces(
        marker_color=ui.GOLD,
        textposition="outside",
        cliponaxis=False,
    )

    ui.show_chart(ui.style_fig(fig, 380, legend=False))


def render():
    _, _, trans = get_core()

    ui.page_header(
        "Transaction Analysis",
        "Analisis pergerakan stok dari transaksi MASUK dan KELUAR.",
        tag=f"{len(trans)} transaksi",
    )

    # Informasi sumber data transaksi
    if overrides().get("transaksi"):
        ui.notice(
            "Sumber transaksi: CSV unggahan melalui Data Explorer."
        )
    elif D.live_database_status():
        ui.notice(
            "Sumber transaksi: PostgreSQL ROKKUS. "
            "Data merupakan pergerakan stok MASUK dan KELUAR.",
            "ok",
        )
    else:
        ui.notice(
            "Koneksi PostgreSQL tidak tersedia. "
            "Data transaksi menggunakan CSV bawaan (sintetis).",
            "warn",
        )

    dmin = trans["tanggal"].min().date()
    dmax = trans["tanggal"].max().date()

    with st.container(border=True):
        c1, c2, c3 = st.columns([1.1, 1.6, 1])

        rng = c1.date_input(
            "Rentang tanggal",
            value=(dmin, dmax),
            min_value=dmin,
            max_value=dmax,
            key="tx_date",
        )

        prods = c2.multiselect(
            "Produk",
            sorted(trans["product_name"].unique()),
            key="tx_prod",
            placeholder="Semua produk",
        )

        kinds = c3.multiselect(
            "Jenis transaksi",
            ["MASUK", "KELUAR"],
            default=["MASUK", "KELUAR"],
            key="tx_kind",
        )

    if not isinstance(rng, (tuple, list)) or len(rng) != 2:
        ui.notice(
            "Pilih tanggal akhir pada filter rentang tanggal "
            "untuk melanjutkan.",
            "warn",
        )
        return

    df = trans[
        (trans["tanggal"].dt.date >= rng[0])
        & (trans["tanggal"].dt.date <= rng[1])
    ]

    if prods:
        df = df[df["product_name"].isin(prods)]

    df = df[df["jenis_transaksi"].isin(kinds)]

    m = df[df["jenis_transaksi"] == "MASUK"]
    k = df[df["jenis_transaksi"] == "KELUAR"]

    # KPI transaksi
    ui.kpi_row([
        ui.kpi(
            "Transaksi MASUK",
            ui.fmt(len(m)),
            "jumlah transaksi",
            "in",
        ),
        ui.kpi(
            "Transaksi KELUAR",
            ui.fmt(len(k)),
            "jumlah transaksi",
            "out",
            "gold",
        ),
        ui.kpi(
            "Kuantitas Masuk",
            ui.fmt(m["jumlah"].sum()),
            "unit",
            "in",
        ),
        ui.kpi(
            "Kuantitas Keluar",
            ui.fmt(k["jumlah"].sum()),
            "unit",
            "out",
            "gold",
        ),
    ])

    st.caption(
        f"Menampilkan {len(df)} dari {len(trans)} transaksi."
    )

    if df.empty:
        ui.notice(
            "Tidak ada transaksi yang cocok dengan filter. "
            "Perluas rentang tanggal atau pilihan produk.",
            "warn",
        )
        return

    # Analisis penjualan harian
    keluar_daily = (
        k.assign(Tanggal=k["tanggal"].dt.date)
        .groupby("Tanggal")["jumlah"]
        .sum()
        .sort_index()
    )

    if not keluar_daily.empty:
        avg_daily = float(keluar_daily.mean())
        high_day = keluar_daily.idxmax()
        low_day = keluar_daily.idxmin()

        ui.kpi_row([
            ui.kpi(
                "Rata-rata Penjualan Harian",
                f"{avg_daily:.1f} unit",
                "transaksi KELUAR per hari aktif",
                "list",
            ),
            ui.kpi(
                "Hari Penjualan Tertinggi",
                f"{int(keluar_daily.max())} unit",
                str(high_day),
                "out",
                "gold",
            ),
            ui.kpi(
                "Hari Penjualan Terendah",
                f"{int(keluar_daily.min())} unit",
                str(low_day),
                "warn",
                "clay",
            ),
        ])

    # Grafik pola penjualan harian
    with st.container(border=True):
        ui.section(
            "Pola Penjualan Harian",
            "kuantitas produk terjual per tanggal",
        )

        daily_sales = (
            keluar_daily.rename("Penjualan")
            .reset_index()
        )

        fig = px.line(
            daily_sales,
            x="Tanggal",
            y="Penjualan",
            markers=True,
        )

        fig.update_traces(
            line_color=ui.FLOW_COLORS["KELUAR"],
            fill="tozeroy",
            fillcolor="rgba(201,162,39,.12)",
        )

        ui.show_chart(ui.style_fig(fig, 360, legend=False))

        if not keluar_daily.empty:
            st.caption(
                f"Rata-rata {avg_daily:.1f} unit/hari aktif "
                f"· tertinggi {high_day} "
                f"({int(keluar_daily.max())} unit) "
                f"· terendah {low_day} "
                f"({int(keluar_daily.min())} unit)."
            )

    # Grafik tren transaksi masuk dan keluar
    with st.container(border=True):
        ui.section(
            "Tren Transaksi Masuk vs Keluar",
            "total kuantitas per tanggal",
        )

        daily = (
            df.assign(
                Tanggal=df["tanggal"].dt.normalize()
            )
            .groupby(
                ["Tanggal", "jenis_transaksi"],
                as_index=False,
            )["jumlah"]
            .sum()
            .rename(
                columns={
                    "jenis_transaksi": "Jenis",
                    "jumlah": "Kuantitas",
                }
            )
        )

        fig = px.line(
            daily,
            x="Tanggal",
            y="Kuantitas",
            color="Jenis",
            markers=True,
            color_discrete_map=ui.FLOW_COLORS,
        )

        ui.show_chart(ui.style_fig(fig, 340))

    # Perbandingan masuk dan keluar
    a, b = st.columns([1, 1])

    with a:
        with st.container(border=True):
            ui.section(
                "Masuk vs Keluar",
                "total kuantitas",
            )

            cmp = (
                df.groupby("jenis_transaksi")
                .agg(
                    Kuantitas=("jumlah", "sum"),
                    Transaksi=("jumlah", "size"),
                )
                .reset_index()
            )

            fig = px.bar(
                cmp,
                x="jenis_transaksi",
                y="Kuantitas",
                color="jenis_transaksi",
                text="Kuantitas",
                color_discrete_map=ui.FLOW_COLORS,
                hover_data={"Transaksi": True},
                labels={"jenis_transaksi": ""},
            )

            fig.update_traces(
                textposition="outside",
                cliponaxis=False,
            )

            ui.show_chart(
                ui.style_fig(fig, 380, legend=False)
            )

    with b:
        with st.container(border=True):
            ui.section(
                "Top 10 Produk: Transaksi KELUAR Terbanyak",
                "berdasarkan jumlah transaksi",
            )

            _top_chart(df, by_count=True)

    # Top 10 berdasarkan kuantitas
    with st.container(border=True):
        ui.section(
            "Top 10 Produk: Kuantitas KELUAR Tertinggi",
            "berdasarkan total unit",
        )

        _top_chart(df, by_count=False)

    # Insight transaksi
    ins = I.transaction_insights(df)

    if ins:
        with st.container(border=True):
            ui.section(
                "Insight Transaksi",
                "berdasarkan filter saat ini",
            )

            for line in ins:
                st.markdown(
                    f'<div class="insight">'
                    f'<span class="dot"></span>'
                    f'<span>{html.escape(line)}</span>'
                    f'</div>',
                    unsafe_allow_html=True,
                )

    # Tabel data transaksi
    ui.section(
        "Data Transaksi",
        "hasil filter",
    )

    view = (
        df[
            [
                "transaction_id",
                "tanggal",
                "product_id",
                "product_name",
                "category",
                "jenis_transaksi",
                "jumlah",
            ]
        ]
        .sort_values("tanggal")
    )

    st.dataframe(
        view,
        use_container_width=True,
        hide_index=True,
        height=360,
        column_config={
            "tanggal": st.column_config.DatetimeColumn(
                "tanggal",
                format="YYYY-MM-DD HH:mm",
            )
        },
    )

    st.download_button(
        "Unduh transaksi terfilter (CSV)",
        view.to_csv(index=False).encode("utf-8"),
        "transaksi_terfilter_rokkus.csv",
        "text/csv",
    )


render()

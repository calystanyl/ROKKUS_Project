
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from utils import ui
from utils.state import get_data
from utils.actual_data import load_actual

STATUS_ORDER = ["Aman", "Menipis", "Habis"]


def format_rupiah(value):
    return f"Rp {value:,.0f}".replace(",", ".")


def render_actual_purchases():
    """Menampilkan catatan pembelian aktual UMKM secara terpisah."""

    ui.section(
        "Riwayat Pembelian Bahan Baku Aktual",
        "catatan operasional UMKM tanggal 7 Desember 2026"
    )

    try:
        purchases = load_actual()["pembelian"].copy()

        required_columns = [
            "id_transaksi",
            "tanggal",
            "nama_item_sebagaimana_dicatat",
            "nominal_pembelian",
            "jumlah_masuk",
            "satuan_jumlah",
        ]

        missing_columns = [
            col for col in required_columns
            if col not in purchases.columns
        ]

        if missing_columns:
            ui.notice(
                f"Kolom pembelian tidak lengkap: {', '.join(missing_columns)}",
                "warn"
            )
            return

        purchases["nominal_pembelian"] = pd.to_numeric(
            purchases["nominal_pembelian"],
            errors="coerce"
        ).fillna(0)

        total_purchase = purchases["nominal_pembelian"].sum()

        c1, c2 = st.columns(2)

        c1.metric(
            "Total Pembelian Aktual",
            format_rupiah(total_purchase)
        )

        c2.metric(
            "Jumlah Transaksi",
            f"{len(purchases)} transaksi"
        )

        st.caption(
            "Sumber: catatan operasional UMKM, 7 Desember 2026."
        )

        display = purchases[required_columns].copy()

        display.columns = [
            "ID Transaksi",
            "Tanggal",
            "Nama Item",
            "Nominal Pembelian",
            "Jumlah Masuk",
            "Satuan",
        ]

        display["Nominal Pembelian"] = display[
            "Nominal Pembelian"
        ].apply(format_rupiah)

        display["Jumlah Masuk"] = display[
            "Jumlah Masuk"
        ].apply(
            lambda value: (
                "Tidak tercatat"
                if pd.isna(value) or str(value).strip() == ""
                else value
            )
        )

        display["Satuan"] = display["Satuan"].fillna(
            "Tidak tercatat"
        )

        st.dataframe(
            display,
            use_container_width=True,
            hide_index=True
        )

        ui.notice(
            "Nominal pembelian merupakan total pengeluaran transaksi, "
            "bukan harga satuan bahan baku. Jumlah barang masuk belum "
            "tercatat sehingga harga satuan belum dapat dihitung. "
            "Data pembelian aktual ini tidak digabungkan dengan "
            "dataset stok sintetis.",
            "warn"
        )

    except FileNotFoundError:
        ui.notice(
            "File pembelian aktual tidak ditemukan. Periksa folder "
            "revisi-data-bahan-baku/02_DATA_OPERASIONAL_AKTUAL.",
            "warn"
        )

    except Exception as error:
        ui.notice(
            f"Data pembelian aktual gagal dimuat: {error}",
            "warn"
        )


def render_price_simulation(df):
    """Simulasi sensitivitas harga dan dampak biaya produksi."""

    with st.container(border=True):
        ui.section(
            "Analisis Perubahan Harga Bahan Baku",
            "simulasi sensitivitas harga dan dampak biaya produksi"
        )

        ui.notice(
            "Simulasi menggunakan harga dasar dan kebutuhan yang "
            "diinput pengguna. Dataset belum memiliki riwayat harga "
            "satuan, sehingga grafik bukan tren historis aktual.",
            "warn"
        )

        material_options = df["material_name"].tolist()

        chosen = st.selectbox(
            "Pilih bahan baku",
            material_options,
            key="price_material"
        )

        p1, p2, p3 = st.columns(3)

        base_price = p1.number_input(
            "Harga dasar per satuan (Rp)",
            min_value=0,
            value=1000,
            step=500,
            key="price_base"
        )

        change_pct = p2.slider(
            "Perubahan harga skenario (%)",
            min_value=-50,
            max_value=100,
            value=10,
            step=5,
            key="price_change"
        )

        usage = p3.number_input(
            "Kebutuhan per produk (satuan)",
            min_value=0.0,
            value=1.0,
            step=0.5,
            key="price_usage"
        )

        projected = base_price * (1 + change_pct / 100)

        base_cost = base_price * usage
        projected_cost = projected * usage
        cost_delta = projected_cost - base_cost

        k1, k2, k3, k4 = st.columns(4)

        k1.metric(
            "Harga Dasar",
            format_rupiah(base_price)
        )

        k2.metric(
            "Harga Skenario",
            format_rupiah(projected),
            f"{change_pct:+d}%"
        )

        k3.metric(
            "Perubahan Biaya per Produk",
            format_rupiah(cost_delta),
            f"{change_pct:+d}%"
        )

        k4.metric(
            "Biaya Bahan per Produk",
            format_rupiah(projected_cost)
        )

        st.caption(
            f"Bahan terpilih: {chosen}. "
            f"Perhitungan menggunakan kebutuhan "
            f"{usage:g} satuan per produk."
        )

        scenario_pct = list(range(-50, 101, 5))

        sensitivity = pd.DataFrame({
            "Perubahan Harga (%)": scenario_pct
        })

        sensitivity["Biaya per Produk (Rp)"] = [
            base_price * (1 + pct / 100) * usage
            for pct in scenario_pct
        ]

        ui.section(
            "Grafik Sensitivitas Perubahan Harga",
            "simulasi biaya bahan per produk pada berbagai skenario"
        )

        fig = px.line(
            sensitivity,
            x="Perubahan Harga (%)",
            y="Biaya per Produk (Rp)",
            markers=True
        )

        fig.add_vline(
            x=0,
            line_dash="dash",
            line_color=ui.FOREST
        )

        fig.add_vline(
            x=change_pct,
            line_dash="dot",
            line_color=ui.GOLD
        )

        ui.show_chart(
            ui.style_fig(fig, 330, legend=False)
        )

        ui.section(
            "Perbandingan Biaya Produksi",
            "biaya bahan terpilih sebelum dan sesudah skenario"
        )

        comparison = pd.DataFrame({
            "Kondisi": [
                "Biaya dasar",
                "Biaya skenario"
            ],
            "Biaya per Produk (Rp)": [
                base_cost,
                projected_cost
            ]
        })

        fig = px.bar(
            comparison,
            x="Kondisi",
            y="Biaya per Produk (Rp)",
            text="Biaya per Produk (Rp)"
        )

        fig.update_traces(
            marker_color=[ui.FOREST, ui.GOLD],
            texttemplate="Rp %{y:,.0f}",
            textposition="outside",
            cliponaxis=False
        )

        ui.show_chart(
            ui.style_fig(fig, 330, legend=False)
        )


def render():
    bb = get_data()["bahan_baku"].copy()

    ui.page_header(
        "Raw Material Monitoring",
        "Pemantauan stok bahan baku berdasarkan dataset estimasi sintetis.",
        tag=f"{len(bb)} bahan baku"
    )

    basis = " ".join(
        sorted(set(bb["data_basis"].astype(str)))
    )

    ui.notice(
        "Data bahan baku merupakan estimasi sintetis berdasarkan "
        "asumsi stok awal/masuk dan pemetaan kebutuhan bahan "
        "(BOM sintetis) yang belum dikonfirmasi pemilik UMKM. "
        "Bukan stok aktual.",
        "warn"
    )

    with st.expander("Dasar data (kolom data_basis)"):
        st.write(basis)

    counts = bb["stock_status"].value_counts()

    ui.kpi_row([
        ui.kpi(
            "Jumlah Bahan Baku",
            str(len(bb)),
            f"{bb['category'].nunique()} kategori",
            "box"
        ),
        ui.kpi(
            "Aman",
            str(int(counts.get("Aman", 0))),
            "stok ≥ batas minimum",
            "ok"
        ),
        ui.kpi(
            "Menipis",
            str(int(counts.get("Menipis", 0))),
            "stok di bawah batas minimum",
            "warn",
            "gold"
        ),
        ui.kpi(
            "Habis",
            str(int(counts.get("Habis", 0))),
            "stok 0",
            "x",
            "clay"
        ),
    ])

    st.caption(
        "Stok tidak dijumlahkan antar-bahan karena satuannya "
        "berbeda (gram, pcs, slice)."
    )

    # Filter bahan baku
    with st.container(border=True):
        c1, c2, c3 = st.columns([1.3, 1.2, 1.2])

        q = c1.text_input(
            "Cari bahan baku",
            placeholder="mis. Selai atau BB013",
            key="rm_q"
        )

        cats = c2.multiselect(
            "Kategori",
            sorted(bb["category"].unique()),
            key="rm_cat",
            placeholder="Semua kategori"
        )

        stats = c3.multiselect(
            "Status",
            STATUS_ORDER,
            key="rm_status",
            placeholder="Semua status"
        )

    df = bb

    if q.strip():
        k = q.strip().lower()

        df = df[
            df["material_name"].str.lower().str.contains(
                k,
                regex=False
            )
            | df["material_id"].str.lower().str.contains(
                k,
                regex=False
            )
        ]

    if cats:
        df = df[df["category"].isin(cats)]

    if stats:
        df = df[df["stock_status"].isin(stats)]

    st.caption(
        f"Menampilkan {len(df)} dari {len(bb)} bahan baku."
    )

    if df.empty:
        ui.notice(
            "Tidak ada bahan baku yang cocok dengan filter.",
            "warn"
        )
        return

    # Visualisasi stok
    left, right = st.columns([1, 1.5])

    with left:
        with st.container(border=True):
            ui.section(
                "Distribusi Status",
                "Aman / Menipis / Habis"
            )

            vc = df["stock_status"].value_counts()

            labels = [
                s for s in STATUS_ORDER
                if vc.get(s, 0) > 0
            ]

            fig = go.Figure(
                go.Pie(
                    labels=labels,
                    values=[
                        int(vc[s]) for s in labels
                    ],
                    hole=0.64,
                    sort=False,
                    marker=dict(
                        colors=[
                            ui.STATUS_COLORS[s]
                            for s in labels
                        ],
                        line=dict(
                            color="white",
                            width=3
                        )
                    ),
                    textinfo="value",
                    hovertemplate=(
                        "%{label}: %{value} bahan<extra></extra>"
                    )
                )
            )

            fig.add_annotation(
                text=(
                    f"<b>{len(df)}</b><br>"
                    '<span style="font-size:12px;color:#6B7A6F">'
                    "bahan</span>"
                ),
                showarrow=False,
                font=dict(
                    size=26,
                    color=ui.FOREST
                )
            )

            ui.show_chart(
                ui.style_fig(fig, 360)
            )

    with right:
        with st.container(border=True):
            ui.section(
                "Rasio Stok Akhir terhadap Min Stock",
                "garis 1,0 = tepat di batas minimum"
            )

            r = df[df["min_stock"] > 0].copy()

            r["Rasio"] = (
                r["stok_akhir"] / r["min_stock"]
            ).round(2)

            r = r.sort_values("Rasio")

            fig = px.bar(
                r,
                x="Rasio",
                y="material_name",
                orientation="h",
                color="stock_status",
                color_discrete_map=ui.STATUS_COLORS,
                category_orders={
                    "stock_status": STATUS_ORDER
                },
                hover_data={
                    "stok_akhir": True,
                    "min_stock": True,
                    "unit": True,
                    "stock_status": False
                },
                labels={
                    "material_name": "",
                    "stock_status": "Status"
                }
            )

            fig.add_vline(
                x=1,
                line_dash="dash",
                line_color=ui.FOREST
            )

            ui.show_chart(
                ui.style_fig(fig, 360)
            )

    # Pembelian aktual terpisah dari data stok sintetis
    with st.container(border=True):
        render_actual_purchases()

    # Simulasi perubahan harga
    render_price_simulation(df)

    # Tabel stok bahan baku
    ui.section(
        "Tabel Bahan Baku",
        "estimasi sintetis"
    )

    show_cols = [
        "material_id",
        "material_name",
        "category",
        "unit",
        "stok_awal",
        "total_masuk",
        "total_keluar",
        "stok_akhir",
        "min_stock",
        "stock_status"
    ]

    names = [
        "ID",
        "Bahan",
        "Kategori",
        "Satuan",
        "Stok Awal",
        "Masuk",
        "Keluar",
        "Stok Akhir",
        "Min Stock",
        "Status"
    ]

    view = df[show_cols].copy()
    view.columns = names

    st.dataframe(
        ui.style_status(view, "Status"),
        use_container_width=True,
        hide_index=True,
        height=min(
            740,
            38 * (len(view) + 1) + 3
        )
    )

    st.download_button(
        "Unduh bahan baku terfilter (CSV)",
        df.to_csv(index=False).encode("utf-8"),
        "bahan_baku_terfilter_rokkus.csv",
        "text/csv"
    )


render()

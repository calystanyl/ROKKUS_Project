import plotly.express as px
import streamlit as st

from utils import analytics as A
from utils import ui
from utils.state import get_data


PRICE_STATUS_ICON = {A.PRICE_UP: "▲ Naik", A.PRICE_DOWN: "▼ Turun", A.PRICE_SAME: "= Tetap", A.PRICE_INVALID: "Tidak valid"}


def _rp(x) -> str:
    return "Rp " + ui.fmt(round(float(x)))


def _signed_rp(x) -> str:
    return ("+" if x > 0 else "") + _rp(x)


def _pct(x) -> str:
    return "n/a" if x is None else f"{x:+.2f}%"


def price_comparison_section(bb) -> None:
    """Simulasi perubahan harga (harga awal vs harga baru) + dampak biaya. Semua harga = input pengguna."""
    with st.container(border=True):
        ui.section("Simulasi Perubahan Harga", "DATA SIMULASI: bukan riwayat harga aktual")
        names = dict(zip(bb["material_id"], bb["material_name"]))
        picks = st.multiselect("Pilih bahan baku untuk dibandingkan", list(names), format_func=lambda i: f"{i} - {names[i]}",
                               key="mp_cmp_pick", placeholder="Pilih satu atau lebih")
        base, new = {}, {}
        for mid in picks:
            row = bb[bb["material_id"] == mid].iloc[0]
            c1, c2 = st.columns(2)
            with c1:
                base[mid] = st.number_input(f"Harga awal per {row['unit']} - {row['material_name']} (Rp)", min_value=0.0, value=0.0,
                                            step=1.0, key=f"mp_base_{mid}")
            with c2:
                new[mid] = st.number_input(f"Harga baru per {row['unit']} - {row['material_name']} (Rp)", min_value=0.0, value=0.0,
                                           step=1.0, key=f"mp_new_{mid}")
        if not picks:
            st.caption("Pilih bahan baku, lalu isi harga awal (baseline) dan harga baru lebih dari 0 untuk melihat perubahan harga dan dampak biayanya.")
            return

        comp = A.price_comparison_table(bb, base, new)
        for _, r in comp[comp["status"] == A.PRICE_INVALID].iterrows():
            ui.notice(f"{r['material_id']} - {r['material_name']}: {r['keterangan']}", "warn")
        ok = comp[comp["status"] != A.PRICE_INVALID]
        if ok.empty:
            return

        show = comp.assign(status=comp["status"].map(PRICE_STATUS_ICON)).rename(columns={
            "material_id": "ID", "material_name": "Bahan Baku", "unit": "Satuan", "harga_awal": "Harga Awal (Rp)",
            "harga_baru": "Harga Baru (Rp)", "selisih": "Selisih (Rp)", "persen": "Perubahan (%)",
            "status": "Status", "keterangan": "Keterangan"})
        st.dataframe(show, use_container_width=True, hide_index=True, column_config={
            "Harga Awal (Rp)": st.column_config.NumberColumn(format="%.2f"),
            "Harga Baru (Rp)": st.column_config.NumberColumn(format="%.2f"),
            "Selisih (Rp)": st.column_config.NumberColumn(format="%.2f"),
            "Perubahan (%)": st.column_config.NumberColumn(format="%.2f"),
        })

        long = ok.melt(id_vars=["material_name", "unit"], value_vars=["harga_awal", "harga_baru"], var_name="jenis", value_name="harga")
        long["jenis"] = long["jenis"].map({"harga_awal": "Harga Awal", "harga_baru": "Harga Baru"})
        fig = px.bar(long, x="material_name", y="harga", color="jenis", barmode="group", hover_data={"unit": True},
                     color_discrete_map={"Harga Awal": ui.SAGE, "Harga Baru": ui.GOLD},
                     labels={"material_name": "", "harga": "Harga per satuan (Rp)", "jenis": "", "unit": "Satuan"})
        ui.show_chart(ui.style_fig(fig, 340))
        st.caption("Satuan tiap bahan berbeda (pcs, gram, slice) sehingga skala harga tidak setara; baca kolom Perubahan (%) untuk membandingkan antarbahan.")

        impact = A.cost_impact(bb, base, new)
        tot = A.cost_impact_summary(impact)
        ui.section("Dampak ke Biaya Pemakaian Bahan Baku", f"{tot['jumlah_bahan']} bahan dengan harga valid")
        ui.kpi_row([
            ui.kpi("Biaya Sebelum (Sim.)", _rp(tot["sebelum"]), "harga awal x total keluar", "layers"),
            ui.kpi("Biaya Sesudah (Sim.)", _rp(tot["sesudah"]), "harga baru x total keluar", "out", "gold"),
            ui.kpi("Selisih Biaya", _signed_rp(tot["selisih"]), "sesudah - sebelum", "warn"),
            ui.kpi("Perubahan Biaya", _pct(tot["persen"]), "terhadap biaya sebelum", "list"),
        ])
        st.dataframe(impact.rename(columns={
            "material_id": "ID", "material_name": "Bahan Baku", "unit": "Satuan", "pemakaian": "Pemakaian (total keluar)",
            "harga_awal": "Harga Awal (Rp)", "harga_baru": "Harga Baru (Rp)", "biaya_sebelum": "Biaya Sebelum (Rp)",
            "biaya_sesudah": "Biaya Sesudah (Rp)", "selisih_biaya": "Selisih Biaya (Rp)", "persen_biaya": "Perubahan Biaya (%)"}),
            use_container_width=True, hide_index=True, column_config={
                "Perubahan Biaya (%)": st.column_config.NumberColumn(format="%.2f"),
                "Selisih Biaya (Rp)": st.column_config.NumberColumn(format="%.2f"),
            })
        ui.notice("Hasil ini SIMULASI berdasarkan asumsi harga yang Anda masukkan. Pemakaian memakai estimasi sintetis dataset "
                  "(total keluar periode data), bukan harga atau pembelian aktual UMKM. Bahan dengan input tidak valid tidak ikut dihitung.")


def render():
    bb = get_data()["bahan_baku"].copy()
    ui.page_header("Analisis Harga Bahan Baku", "Harga bahan baku belum tersedia pada dataset.", tag=f"{len(bb)} bahan baku")

    if A.has_price_column(bb):
        ui.notice("Kolom harga terdeteksi pada dataset, tetapi analisis harga resmi belum dibuat. Gunakan kalkulator simulasi di bawah.", "warn")
    else:
        ui.notice("Dataset bahan baku TIDAK memiliki riwayat harga. Tidak ada tren harga aktual yang ditampilkan agar tidak mengarang angka; perbandingan harga di bawah murni simulasi dari input Anda.", "warn")

    with st.container(border=True):
        ui.section("Kalkulator Simulasi Biaya", "DATA SIMULASI: harga diisi manual, tidak disimpan")
        names = dict(zip(bb["material_id"], bb["material_name"]))
        picks = st.multiselect("Pilih bahan baku", list(names), format_func=lambda i: f"{i} - {names[i]}", key="mp_pick", placeholder="Pilih satu atau lebih")
        prices = {}
        for mid in picks:
            row = bb[bb["material_id"] == mid].iloc[0]
            prices[mid] = st.number_input(f"Harga per {row['unit']} untuk {row['material_name']} (Rp, asumsi)", min_value=0.0, value=0.0, step=1.0, key=f"mp_price_{mid}")
        sim = A.material_cost_simulation(bb, {k: v for k, v in prices.items() if v > 0})
        if sim.empty:
            st.caption("Isi harga lebih dari 0 untuk melihat estimasi biaya pemakaian dan nilai stok akhir.")
        else:
            ui.kpi_row([
                ui.kpi("Biaya Pemakaian (Sim.)", "Rp " + ui.fmt(sim["biaya_pemakaian"].sum()), "harga asumsi x total keluar", "out", "gold"),
                ui.kpi("Nilai Stok Akhir (Sim.)", "Rp " + ui.fmt(sim["nilai_stok_akhir"].sum()), "harga asumsi x stok akhir", "layers"),
            ])
            st.dataframe(sim, use_container_width=True, hide_index=True)

    price_comparison_section(bb)

    ui.section("Pemakaian Bahan Baku", "estimasi sintetis; satuan berbeda sehingga tidak dijumlahkan")
    st.dataframe(bb[["material_id", "material_name", "category", "unit", "total_masuk", "total_keluar", "stok_akhir", "stock_status"]],
                 use_container_width=True, hide_index=True, height=min(740, 38 * (len(bb) + 1) + 3))


render()

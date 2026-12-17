import plotly.express as px
import streamlit as st

from utils import analytics as A
from utils import ui
from utils.state import get_core


def render():
    _, _, trans = get_core()
    ui.page_header("Analisis Penjualan Harian", "Pola stok KELUAR per hari dan per nama hari.", tag=f"{A.period_days(trans)} hari")
    ui.notice("Stok KELUAR dipakai sebagai proxy penjualan; angka ini BUKAN transaksi penjualan aktual. Hari tanpa transaksi dihitung 0 dan seluruh periode data diperhitungkan. Data sintetis (simulasi).")

    daily = A.daily_series(trans, "KELUAR")
    if daily.empty or daily["kuantitas"].sum() == 0:
        ui.notice("Tidak ada transaksi KELUAR pada data ini.", "warn")
        return

    ext = A.daily_extremes(daily)
    peak, low = ext["tertinggi"], ext["terendah"]
    wk = A.weekend_vs_weekday(daily)
    ui.kpi_row([
        ui.kpi("Total Keluar", ui.fmt(daily["kuantitas"].sum()), f"unit dalam {len(daily)} hari", "out", "gold"),
        ui.kpi("Rata-rata per Hari", f"{daily['kuantitas'].mean():.1f}", "unit", "layers"),
        ui.kpi("Hari Tertinggi", f"{peak['tanggal']:%d %b}", f"{peak['hari']}, {ui.fmt(peak['kuantitas'])} unit", "warn"),
        ui.kpi("Hari Terendah", f"{low['tanggal']:%d %b}", f"{low['hari']}, {ui.fmt(low['kuantitas'])} unit", "x"),
        ui.kpi("Akhir Pekan vs Hari Kerja", f"{wk['weekend']:.1f} / {wk['weekday']:.1f}", "rata-rata unit per hari", "list"),
    ])
    if low["jumlah_hari_sama"] > 1:
        st.caption(f"Ada {low['jumlah_hari_sama']} hari dengan {ui.fmt(low['kuantitas'])} unit keluar; "
                   "yang ditampilkan adalah tanggal paling awal.")
    if peak["jumlah_hari_sama"] > 1:
        st.caption(f"Ada {peak['jumlah_hari_sama']} hari dengan {ui.fmt(peak['kuantitas'])} unit keluar; "
                   "yang ditampilkan adalah tanggal paling awal.")

    with st.container(border=True):
        ui.section("Tren Harian", "unit keluar per tanggal")
        fig = px.line(daily, x="tanggal", y="kuantitas", markers=True, labels={"tanggal": "Tanggal", "kuantitas": "Unit keluar"})
        fig.update_traces(line_color=ui.GOLD)
        ui.show_chart(ui.style_fig(fig, 340, legend=False))

    prof = A.weekday_profile(daily)
    with st.container(border=True):
        ui.section("Rata-rata per Nama Hari", "unit keluar")
        fig = px.bar(prof, x="hari", y="rata_rata", text="rata_rata", hover_data={"jumlah_hari": True}, labels={"hari": "", "rata_rata": "Rata-rata unit"})
        fig.update_traces(marker_color=ui.FOREST, textposition="outside", cliponaxis=False)
        ui.show_chart(ui.style_fig(fig, 340, legend=False))
        st.caption("Tiap nama hari hanya muncul 4-5 kali dalam satu bulan, jadi pola ini indikatif, bukan kesimpulan statistik.")

    ui.section("Data Harian")
    st.dataframe(daily.rename(columns={"tanggal": "Tanggal", "kuantitas": "Unit Keluar", "hari": "Hari"}),
                 use_container_width=True, hide_index=True, height=320,
                 column_config={"Tanggal": st.column_config.DateColumn("Tanggal", format="YYYY-MM-DD")})


render()

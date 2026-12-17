
"""ROKKUS Stock Intelligence -- dashboard Data Science (Streamlit).

Jalankan standalone:
    streamlit run app.py --server.port 8502

Mode embed:
    http://localhost:8502/?embed=true
"""

import html

import streamlit as st

# =========================================================
# 1. KONFIGURASI HALAMAN
# =========================================================

# Harus menjadi perintah Streamlit pertama.
st.set_page_config(
    page_title="ROKKUS Stock Intelligence",
    page_icon=":material/inventory_2:",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Deteksi mode embed.
is_embed = st.query_params.get("embed", "") == "true"


# =========================================================
# 2. IMPORT MODUL
# =========================================================

from utils import data as D
from utils.state import overrides
from utils.ui import load_css


# =========================================================
# 3. MEMUAT CSS DASHBOARD
# =========================================================

load_css()


# =========================================================
# 4. CSS KHUSUS MODE EMBED
# =========================================================

if is_embed:
    st.markdown(
        """
        <style>
        /* Sembunyikan sidebar Streamlit pada mode embed */
        section[data-testid="stSidebar"],
        [data-testid="stSidebar"],
        [data-testid="stSidebarNav"],
        [data-testid="stSidebarCollapsedControl"],
        [data-testid="stSidebarHeader"] {
            display: none !important;
            visibility: hidden !important;
            width: 0 !important;
            min-width: 0 !important;
            max-width: 0 !important;
            transform: translateX(-100%) !important;
        }

        /* Hilangkan ruang sidebar */
        [data-testid="stAppViewContainer"] {
            margin-left: 0 !important;
            padding-left: 0 !important;
        }

        [data-testid="stMain"] {
            margin-left: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
        }

        /* Area konten utama */
        [data-testid="stMainBlockContainer"],
        .block-container {
            width: 100% !important;
            max-width: 100% !important;
            padding: 1rem 1.4rem 2rem !important;
            margin-left: 0 !important;
        }

        /* Latar dashboard */
        .stApp {
            background-color: #FAF7F0 !important;
        }

        /* Sembunyikan navigasi bawaan */
        [data-testid="stMain"] [data-testid="stPageLink-NavLink"] {
            display: none !important;
        }
        </style>
        """,
        unsafe_allow_html=True,
    )


# =========================================================
# STATUS SUMBER DATA TERINTEGRASI
# =========================================================
if D.live_database_status():
    st.success("Sumber data: PostgreSQL ROKKUS. Data stok dan transaksi diambil dari database web dan diperbarui otomatis setiap 30 detik.")
else:
    st.warning("Sumber data: CSV sintetis. Koneksi PostgreSQL belum aktif; periksa backend/.env, PostgreSQL, dan dependensi dashboard.")


# =========================================================
# 5. NAVIGASI HALAMAN
# =========================================================


pages = [
    st.Page(
        "views/overview.py",
        title="Overview",
        icon=":material/space_dashboard:",
        default=True,
    ),
    st.Page(
        "views/product_inventory.py",
        title="Product Inventory",
        icon=":material/inventory_2:",
    ),
    st.Page(
        "views/transaction_analysis.py",
        title="Transaction Analysis",
        icon=":material/swap_vert:",
    ),
    st.Page(
        "views/raw_material.py",
        title="Raw Material Monitoring",
        icon=":material/grain:",
    ),
    st.Page(
        "views/data_explorer.py",
        title="Data Explorer",
        icon=":material/table_view:",
    ),

    # Lima halaman analisis Data Science
    st.Page(
        "views/stock_condition.py",
        title="Kondisi Stok",
        url_path="kondisi-stok",
    ),
    st.Page(
        "views/best_sellers.py",
        title="Produk Terlaris",
        url_path="produk-terlaris",
    ),
    st.Page(
        "views/daily_sales.py",
        title="Pola Harian",
        url_path="penjualan-harian",
    ),
    st.Page(
        "views/stock_turnover.py",
        title="Perputaran Stok",
        url_path="perputaran-stok",
    ),
    st.Page(
        "views/material_price.py",
        title="Harga Bahan Baku",
        url_path="harga-bahan-baku",
    ),
]

# Mode embed menggunakan navigasi dari React.
# Mode standalone menggunakan sidebar Streamlit.
nav = st.navigation(
    pages,
    position="hidden" if is_embed else "sidebar",
)


# =========================================================
# 6. INFORMASI SUMBER DATA
# =========================================================

ov = overrides()

if ov:
    names = ", ".join(
        D.DATASETS[k]["file"]
        for k in ov
        if k in D.DATASETS
    )

    src = f"Data unggahan aktif: {html.escape(names)}"

else:
    if D.live_database_status():
        src = (
            "Sumber data: PostgreSQL ROKKUS untuk stok dan transaksi. "
            "Bahan baku menggunakan CSV sintetis."
        )
    else:
        src = "Sumber dataset: file CSV bawaan folder data/"


# =========================================================
# 7. SIDEBAR INFORMASI SUMBER DATA
# Hanya tampil pada mode standalone
# =========================================================

if not is_embed:
    st.sidebar.markdown(
        f"""<div class="side-note">
<div class="side-note-title">Informasi Sumber Data</div>
<p>
Data stok dan transaksi diambil dari PostgreSQL
ROKKUS jika koneksi tersedia. Data bahan baku masih
menggunakan estimasi sintetis.
</p>
<p>
<b>Catatan:</b> Stok bahan baku masih berupa
estimasi sintetis. Data pembelian aktual hanya
mencakup transaksi yang tersedia.
</p>
<div class="side-note-source">{src}</div>
<div class="side-note-footer">
Asah 2026 | Data Science<br>
Tim A26-CS159
</div>
</div>""",
        unsafe_allow_html=True,
    )


# =========================================================
# 8. MENJALANKAN NAVIGASI
# =========================================================

nav.run()

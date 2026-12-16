"""ROKKUS Stock Intelligence — dashboard Streamlit."""
import streamlit as st

st.set_page_config(
    page_title="ROKKUS Stock Intelligence",
    page_icon=":material/inventory_2:",
    layout="wide",
    initial_sidebar_state="collapsed",
)

from utils import data as D
from utils.state import overrides
from utils.ui import load_css

load_css()

is_embed = st.query_params.get("embed") == "true"

if is_embed:
    st.markdown("""
    <style>
    section[data-testid="stSidebar"],
    [data-testid="stSidebar"],
    [data-testid="stSidebarCollapsedControl"] {
        display: none !important;
        width: 0 !important;
    }
    [data-testid="stMain"] {
        margin-left: 0 !important;
    }
    [data-testid="stMainBlockContainer"] {
        max-width: 100% !important;
        padding-left: 2rem !important;
        padding-right: 2rem !important;
    }
    </style>
    """, unsafe_allow_html=True)

pages = [
    st.Page("views/overview.py", title="Overview", icon=":material/space_dashboard:", default=True),
    st.Page("views/product_inventory.py", title="Product Inventory", icon=":material/inventory_2:"),
    st.Page("views/transaction_analysis.py", title="Transaction Analysis", icon=":material/swap_vert:"),
    st.Page("views/raw_material.py", title="Raw Material Monitoring", icon=":material/grain:"),
    st.Page("views/data_explorer.py", title="Data Explorer", icon=":material/table_view:"),
]

nav = st.navigation(pages, position="top" if is_embed else "sidebar")

if not is_embed:
    ov = overrides()
    if ov:
        names = ", ".join(D.DATASETS[k]["file"] for k in ov)
        src = f'<span class="up">Memakai data unggahan:</span> {names}'
    else:
        src = "Memakai file CSV konfigurasi dashboard"
    st.sidebar.markdown(
        f'<div class="side-note"><b>Status sumber data</b><br>{src}<br><br>'
        'Asah 2026 · Data Science<br>Tim A26-CS159</div>',
        unsafe_allow_html=True,
    )

nav.run()

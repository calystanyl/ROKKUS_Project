"""Akses data untuk halaman Streamlit. File CSV asli di folder data/ tidak pernah ditimpa;
data unggahan hanya disimpan di st.session_state selama sesi browser berjalan."""
from __future__ import annotations

import streamlit as st

from utils import data as D


@st.cache_data(ttl=30, show_spinner=False)
def _load_original(key: str):
    return D.prepare(key, D.read_original(key))


def overrides() -> dict:
    return st.session_state.setdefault("overrides", {})


def set_override(key: str, df, filename: str) -> None:
    overrides()[key] = {"df": df, "filename": filename}


def clear_override(key: str | None = None) -> None:
    ov = overrides()
    if key is None:
        ov.clear()
    else:
        ov.pop(key, None)


def get_data() -> dict:
    """Mengembalikan dict {kunci_dataset: DataFrame} -- data unggahan bila ada, selain itu data asli."""
    ov = overrides()
    try:
        return {k: (ov[k]["df"].copy() if k in ov else _load_original(k)) for k in D.DATASETS}
    except FileNotFoundError as e:
        st.error(f"File dataset tidak ditemukan di folder data/: {e.filename}. Pastikan keempat CSV ada di folder data/.")
        st.stop()


def get_core():
    """(data, master stok + min_stock, transaksi + nama produk). Menghentikan halaman bila gabungan gagal."""
    data = get_data()
    try:
        master = D.build_master(data["stok"], data["produk_jadi"])
        trans = D.trans_with_names(data["transaksi"], data["stok"])
    except Exception as e:  # noqa: BLE001 - tampilkan pesan yang ramah
        st.error(f"Dataset tidak dapat digabungkan melalui product_id: {e}")
        st.info("Buka halaman Data Explorer lalu klik 'Kembalikan ke data asli' bila ini terjadi setelah upload.")
        st.stop()
    return data, master, trans

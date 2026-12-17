import pandas as pd
import streamlit as st

from utils import data as D
from utils import ui
from utils.state import clear_override, get_data, overrides, set_override
def render():
    data = get_data()

    ui.page_header(
        "Data Explorer",
        "Telusuri dataset yang dipakai dashboard, periksa kualitas data, dan perbarui data lewat upload CSV."
    )

    key = st.selectbox(
        "Pilih dataset",
        list(D.DATASETS),
        format_func=lambda k: f"{D.DATASETS[k]['label']}  ·  {D.DATASETS[k]['file']}",
        key="dx_ds"
    )

    df = data[key]
    uploaded = overrides()

    live_keys = {"produk_jadi", "stok", "transaksi"}
    is_live = key in live_keys and D.live_database_status()

    if key in uploaded:
        ui.notice(
            f"Dataset sedang menggunakan file unggahan: {uploaded[key]['filename']}. "
            "Data unggahan hanya berlaku selama sesi browser.",
            "warn"
        )
        src = uploaded[key]["filename"] + " (unggahan)"

    elif is_live:
        ui.notice(
            "Sumber data: PostgreSQL ROKKUS. "
            "Data produk dan transaksi diambil langsung dari database web "
            "dan diperbarui otomatis setiap 30 detik."
        )
        src = "PostgreSQL ROKKUS"

    elif key == "bahan_baku":
        ui.notice(
            "Sumber data: dataset estimasi sintetis bahan baku. "
            "Data ini terpisah dari PostgreSQL ROKKUS dan belum merupakan stok aktual."
        )
        src = D.DATASETS[key]["file"] + " (estimasi sintetis)"

    else:
        ui.notice(
            "Sumber data: file dataset lokal. "
            "Data unggahan hanya berlaku selama sesi browser."
        )
        src = D.DATASETS[key]["file"] + " (asli)"

    ui.kpi_row([
        ui.kpi("Jumlah Baris", ui.fmt(len(df)), src, "list"),
        ui.kpi("Jumlah Kolom", str(df.shape[1]), "kolom", "layers"),
        ui.kpi(
            "Sel Kosong",
            str(int(df.isna().sum().sum())),
            "total missing values",
            "warn",
            "gold"
        ),
    ])

    t1, t2, t3, t4, t5 = st.tabs([
        "Tabel Data",
        "Tipe Data",
        "Missing Values",
        "Ringkasan Statistik",
        "Validasi Seluruh Dataset"
    ])

    with t1:
        st.dataframe(
            df,
            use_container_width=True,
            hide_index=True,
            height=420
        )
        st.download_button(
            "Unduh dataset ini (CSV)",
            df.to_csv(index=False).encode("utf-8"),
            D.DATASETS[key]["file"],
            "text/csv"
        )

    with t2:
        types = pd.DataFrame({
            "Kolom": df.columns,
            "Tipe Data": [str(t) for t in df.dtypes],
            "Nilai Unik": [int(df[c].nunique()) for c in df.columns],
            "Contoh": [str(df[c].iloc[0]) if len(df) else "" for c in df.columns]
        })
        st.dataframe(types, use_container_width=True, hide_index=True)

    with t3:
        miss = pd.DataFrame({
            "Kolom": df.columns,
            "Missing": [int(df[c].isna().sum()) for c in df.columns]
        })
        miss["Persen"] = (
            miss["Missing"] / max(len(df), 1) * 100
        ).round(1)

        st.dataframe(miss, use_container_width=True, hide_index=True)

        if miss["Missing"].sum() == 0:
            ui.notice("Tidak ada nilai kosong pada dataset ini.", "ok")

    with t4:
        num = df.select_dtypes("number")

        if num.empty:
            st.info("Dataset ini tidak memiliki kolom angka.")
        else:
            st.markdown("**Kolom angka**")
            st.dataframe(
                num.describe().T.round(2),
                use_container_width=True
            )

        cat = df.select_dtypes(exclude="number")

        if not cat.empty:
            st.markdown("**Kolom non-angka**")
            st.dataframe(
                cat.describe().T.astype(str),
                use_container_width=True
            )

    with t5:
        checks = pd.DataFrame(D.run_checks(data))

        npass = int((checks["Status"] == "PASS").sum())
        nfail = int((checks["Status"] == "FAIL").sum())

        ui.notice(
            f"{npass} pemeriksaan PASS, {nfail} FAIL. "
            "Baris INFO hanya informasi.",
            "ok" if nfail == 0 else "warn"
        )

        def color(v):
            return {
                "PASS": "background-color:#E3EFE5;color:#2E5A3F;font-weight:600",
                "FAIL": "background-color:#F3DAD3;color:#8A2F1B;font-weight:600",
                "INFO": "background-color:#F4F1E4;color:#5C5320;font-weight:600"
            }.get(v, "")

        st.dataframe(
            checks.style.map(color, subset=["Status"]),
            use_container_width=True,
            hide_index=True,
            height=min(900, 38 * (len(checks) + 1) + 3)
        )

    _upload_block(key)


render()

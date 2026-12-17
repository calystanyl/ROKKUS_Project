from pathlib import Path
import re

path = Path("views/raw_material.py")
content = path.read_text(encoding="utf-8")

pattern = r'    with st\.container\(border=True\):\r?\n        ui\.section\("Analisis Perubahan Harga Bahan Baku".*?(?=    ui\.section\("Tabel Bahan Baku")'

replacement = '''    with st.container(border=True):
        ui.section(
            "Analisis Perubahan Harga Bahan Baku",
            "simulasi sensitivitas harga dan dampak biaya produksi"
        )
        ui.notice(
            "Simulasi ini menggunakan harga dan kebutuhan yang diinput pengguna. "
            "Dataset belum memiliki riwayat harga, sehingga grafik bukan tren historis aktual.",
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
        delta = projected - base_price
        base_cost = base_price * usage
        projected_cost = projected * usage
        cost_delta = projected_cost - base_cost

        k1, k2, k3, k4 = st.columns(4)
        k1.metric(
            "Harga Dasar",
            f"Rp {base_price:,.0f}".replace(",", ".")
        )
        k2.metric(
            "Harga Skenario",
            f"Rp {projected:,.0f}".replace(",", "."),
            f"{change_pct:+d}%"
        )
        k3.metric(
            "Perubahan Biaya per Produk",
            f"Rp {cost_delta:,.0f}".replace(",", "."),
            f"{change_pct:+d}%"
        )
        k4.metric(
            "Biaya Bahan per Produk",
            f"Rp {projected_cost:,.0f}".replace(",", ".")
        )

        st.caption(
            f"Bahan terpilih: {chosen}. Perhitungan menggunakan "
            f"kebutuhan {usage:g} satuan per produk."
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
        ui.show_chart(ui.style_fig(fig, 330, legend=False))

        ui.section(
            "Perbandingan Biaya Produksi",
            "biaya bahan terpilih sebelum dan sesudah skenario"
        )
        comparison = pd.DataFrame({
            "Kondisi": ["Biaya dasar", "Biaya skenario"],
            "Biaya per Produk (Rp)": [base_cost, projected_cost]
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
        ui.show_chart(ui.style_fig(fig, 330, legend=False))

'''

updated, count = re.subn(
    pattern,
    lambda match: replacement,
    content,
    count=1,
    flags=re.S
)

if count != 1:
    raise SystemExit("GAGAL: Bagian analisis harga tidak ditemukan. File tidak diubah.")

path.write_text(updated, encoding="utf-8")
print("BERHASIL: Analisis harga bahan baku diperbarui.")

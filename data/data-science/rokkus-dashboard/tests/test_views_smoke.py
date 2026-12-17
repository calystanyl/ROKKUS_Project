"""Smoke test: menjalankan setiap view dengan stub Streamlit/Plotly (jaring pengaman logika pandas).

BUKAN pengganti uji render Streamlit asli: stub hanya membuktikan kode view berjalan tanpa
NameError/KeyError/TypeError pada data nyata dan pada filter kosong. Stub dipasang HANYA
saat streamlit/plotly tidak terpasang.
"""
import importlib.util
import runpy
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
VIEWS = ["stock_condition", "best_sellers", "daily_sales", "stock_turnover", "material_price"]


def _cols(spec, *a, **k):
    n = spec if isinstance(spec, int) else len(spec)
    return [MagicMock() for _ in range(n)]


def _install_stubs():
    st = MagicMock(name="streamlit")
    st.columns.side_effect = _cols
    st.multiselect.return_value = []
    st.slider.side_effect = lambda label, lo, hi, val, **k: val
    st.number_input.return_value = 0.0
    st.cache_data = lambda *a, **k: (lambda f: f) if not (a and callable(a[0])) else a[0]
    st.stop.side_effect = RuntimeError("st.stop dipanggil")
    st.session_state = {}
    sys.modules["streamlit"] = st
    px = MagicMock(name="plotly.express")
    go = MagicMock(name="plotly.graph_objects")
    pl = types.ModuleType("plotly")
    pl.express, pl.graph_objects = px, go
    sys.modules.update({"plotly": pl, "plotly.express": px, "plotly.graph_objects": go})
    return st


@unittest.skipIf(importlib.util.find_spec("streamlit") and importlib.util.find_spec("plotly"),
                 "Streamlit asli terpasang; smoke test berbasis stub dilewati")
class ViewsSmoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.st = _install_stubs()
        cls.px_bar = sys.modules["plotly.express"].bar
        for m in [m for m in sys.modules if m.startswith("utils.")]:
            del sys.modules[m]

    def test_each_view_runs(self):
        for v in VIEWS:
            with self.subTest(view=v):
                self.st.reset_mock(side_effect=False)
                runpy.run_path(str(ROOT / "views" / f"{v}.py"), run_name="__main__")
                self.assertTrue(self.st.markdown.called, f"{v} tidak menulis apa pun")

    def test_best_sellers_filter_matching_nothing(self):
        self.st.multiselect.return_value = ["__kategori_tidak_ada__"]
        try:
            runpy.run_path(str(ROOT / "views" / "best_sellers.py"), run_name="__main__")
        finally:
            self.st.multiselect.return_value = []

    def test_material_price_with_valid_selection_and_price(self):
        self.st.multiselect.return_value = ["BB001", "BB002"]
        self.st.number_input.return_value = 25.0
        try:
            runpy.run_path(str(ROOT / "views" / "material_price.py"), run_name="__main__")
        finally:
            self.st.multiselect.return_value = []
            self.st.number_input.return_value = 0.0

    def _run_capturing_cards(self, view):
        ui = __import__("importlib").import_module("utils.ui")
        cards = []
        with patch.object(ui, "kpi_row", side_effect=lambda c: cards.extend(c)):
            runpy.run_path(str(ROOT / "views" / f"{view}.py"), run_name="__main__")
        return "\n".join(cards)

    def test_daily_sales_menampilkan_kpi_hari_terendah_dan_catatan_proxy(self):
        self.st.reset_mock(side_effect=False)
        html = self._run_capturing_cards("daily_sales")
        self.assertIn("Hari Tertinggi", html)
        self.assertIn("Hari Terendah", html)
        self.assertIn("Rata-rata per Hari", html)
        self.assertIn("unit</div>", html)
        notices = " ".join(str(c.args[0]) for c in self.st.markdown.call_args_list if c.args)
        self.assertIn("BUKAN transaksi penjualan aktual", notices)

    def _run_material_price(self, picks, values):
        """values: {key_number_input: nilai}; key tak dikenal -> 0.0."""
        self.st.multiselect.return_value = picks
        self.st.number_input.side_effect = lambda label, **k: values.get(k.get("key"), 0.0)
        self.st.reset_mock()
        try:
            runpy.run_path(str(ROOT / "views" / "material_price.py"), run_name="__main__")
            return self._dataframes()
        finally:
            self.st.multiselect.return_value = []
            self.st.number_input.side_effect = None
            self.st.number_input.return_value = 0.0

    def _dataframes(self):
        return [c.args[0] for c in self.st.dataframe.call_args_list if c.args]

    def test_material_price_simulasi_harga_naik_turun_tetap(self):
        frames = self._run_material_price(
            ["BB001", "BB002", "BB003"],
            {"mp_base_BB001": 100.0, "mp_new_BB001": 120.0,   # naik
             "mp_base_BB002": 100.0, "mp_new_BB002": 80.0,    # turun
             "mp_base_BB003": 50.0, "mp_new_BB003": 50.0})    # tetap
        comp = next(f for f in frames if "Status" in f.columns)
        self.assertEqual(list(comp["Status"]), ["▲ Naik", "▼ Turun", "= Tetap"])
        self.assertAlmostEqual(comp.iloc[0]["Perubahan (%)"], 20.0)
        self.assertAlmostEqual(comp.iloc[1]["Perubahan (%)"], -20.0)
        self.assertAlmostEqual(comp.iloc[2]["Perubahan (%)"], 0.0)
        impact = next(f for f in frames if "Biaya Sebelum (Rp)" in f.columns)
        self.assertEqual(len(impact), 3)
        self.px_bar.assert_called()  # grafik perbandingan harga dibuat

    def test_material_price_harga_awal_nol_ditampilkan_validasi_tanpa_error(self):
        frames = self._run_material_price(["BB001"], {"mp_base_BB001": 0.0, "mp_new_BB001": 100.0})
        notices = " ".join(str(c.args[0]) for c in self.st.markdown.call_args_list if c.args)
        self.assertIn("Harga awal harus berupa angka lebih dari 0", notices)
        self.assertFalse(any("Biaya Sebelum (Rp)" in f.columns for f in frames))  # tidak ada dampak biaya dari baris tidak valid

    def test_material_price_kalkulator_lama_tetap_berfungsi(self):
        frames = self._run_material_price(["BB001"], {"mp_price_BB001": 10.0})
        sim = next(f for f in frames if "biaya_pemakaian" in f.columns)
        self.assertEqual(len(sim), 1)
        self.assertEqual(sim.iloc[0]["harga_per_satuan"], 10.0)
        # BB001: total_keluar 751, stok_akhir 152 pada dataset -> 10 x 751 dan 10 x 152
        self.assertEqual(sim.iloc[0]["biaya_pemakaian"], 7510.0)
        self.assertEqual(sim.iloc[0]["nilai_stok_akhir"], 1520.0)
        # blok simulasi perubahan harga tidak ikut aktif karena belum ada pilihan di multiselect perbandingan

    def test_material_price_tanpa_pilihan_tidak_error(self):
        self._run_material_price([], {})


if __name__ == "__main__":
    unittest.main()

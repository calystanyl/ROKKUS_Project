"""Tes logika analisis & struktur integrasi. Jalankan dari folder rokkus-dashboard:
    python -m unittest discover -s tests -v
Hanya butuh pandas (tanpa Streamlit/Plotly).
"""
import re
import sys
import unittest
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from utils import analytics as A  # noqa: E402
from utils import data as D  # noqa: E402


def load():
    data = {k: D.prepare(k, D.read_original(k)) for k in D.DATASETS}
    master = D.build_master(data["stok"], data["produk_jadi"])
    trans = D.trans_with_names(data["transaksi"], data["stok"])
    return data, master, trans


class RealData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data, cls.master, cls.trans = load()

    def test_cross_dataset_checks_have_no_fail(self):
        fails = [c for c in D.run_checks(self.data) if c["Status"] == "FAIL"]
        self.assertEqual(fails, [])

    def test_kondisi_stok(self):
        g = A.status_by_category(self.master)
        self.assertEqual(int(g.to_numpy().sum()), len(self.master))
        self.assertEqual(list(g.columns), D.STATUS_ORDER)
        att = A.attention_list(self.master)
        sc = D.status_counts(self.master)
        self.assertEqual(len(att), sc["Low"] + sc["Empty"])
        self.assertTrue(att["stok_akhir"].is_monotonic_increasing)
        self.assertTrue((A.stock_ratio(self.master)["min_stock"] > 0).all())

    def test_produk_terlaris(self):
        top = A.best_sellers(self.master, 10)
        self.assertEqual(len(top), 10)
        self.assertTrue(top["total_keluar"].is_monotonic_decreasing)
        self.assertEqual(top.iloc[0]["total_keluar"], self.master["total_keluar"].max())
        full = A.best_sellers(self.master, 999)
        self.assertAlmostEqual(full["share"].sum(), 1.0, places=6)
        self.assertEqual(int(full["total_keluar"].sum()), int(self.master["total_keluar"].sum()))
        self.assertTrue(((full["price"] * full["total_keluar"]) == full["est_nilai"]).all())
        cat = A.best_sellers(self.master, 999, ["Roti Asin"])
        self.assertEqual(set(cat["category"]), {"Roti Asin"})
        self.assertEqual(A.category_outflow(self.master)["total_keluar"].sum(), self.master["total_keluar"].sum())

    def test_pola_harian(self):
        self.assertEqual(A.period_days(self.trans), 30)
        daily = A.daily_series(self.trans)
        self.assertEqual(len(daily), 30)  # hari kosong tetap ada (diisi 0)
        keluar = int(self.trans.loc[self.trans["jenis_transaksi"] == "KELUAR", "jumlah"].sum())
        self.assertEqual(int(daily["kuantitas"].sum()), keluar)
        self.assertEqual(keluar, int(self.master["total_keluar"].sum()))
        prof = A.weekday_profile(daily)
        self.assertEqual(list(prof["hari"]), A.HARI)
        self.assertEqual(int(prof["jumlah_hari"].sum()), 30)
        self.assertEqual(set(A.weekend_vs_weekday(daily)), {"weekday", "weekend"})

    def test_perputaran(self):
        t = A.turnover_table(self.master, 30)
        self.assertEqual(len(t), len(self.master))
        self.assertFalse(t["rasio"].isin([float("inf"), float("-inf")]).any())
        self.assertFalse(t["hari_bertahan"].isin([float("inf"), float("-inf")]).any())
        self.assertTrue(set(t["kecepatan"]) <= set(A.TURNOVER_ORDER))
        row = t.iloc[0]
        self.assertAlmostEqual(row["rasio"], round(row["total_keluar"] / ((row["stok_awal"] + row["stok_akhir"]) / 2), 2))

    def test_harga_bahan_baku_tidak_mengarang(self):
        bb = self.data["bahan_baku"]
        self.assertFalse(A.has_price_column(bb))
        self.assertTrue(A.material_cost_simulation(bb, {}).empty)
        mid = bb.iloc[0]
        sim = A.material_cost_simulation(bb, {mid["material_id"]: 10})
        self.assertEqual(len(sim), 1)
        self.assertEqual(sim.iloc[0]["biaya_pemakaian"], 10 * mid["total_keluar"])
        self.assertEqual(sim.iloc[0]["nilai_stok_akhir"], 10 * mid["stok_akhir"])


class EdgeCases(unittest.TestCase):
    def test_empty_transactions(self):
        e = pd.DataFrame({"tanggal": pd.to_datetime([]), "jenis_transaksi": [], "jumlah": []})
        self.assertEqual(A.period_days(e), 0)
        self.assertTrue(A.daily_series(e).empty)
        self.assertTrue(A.weekday_profile(A.daily_series(e)).empty)
        self.assertEqual(A.weekend_vs_weekday(A.daily_series(e)), {"weekday": 0.0, "weekend": 0.0})

    def test_turnover_zero_average_stock(self):
        m = pd.DataFrame({"product_id": ["X"], "product_name": ["X"], "category": ["c"],
                          "stok_awal": [0], "stok_akhir": [0], "total_keluar": [0]})
        t = A.turnover_table(m, 30)
        self.assertTrue(pd.isna(t.iloc[0]["rasio"]))
        self.assertEqual(t.iloc[0]["kecepatan"], "Tidak bergerak")
        self.assertEqual(len(A.turnover_table(m, 0)), 1)  # days=0 tidak error

    def test_best_sellers_all_zero_and_topn_zero(self):
        m = pd.DataFrame({"product_id": ["X", "Y"], "product_name": ["X", "Y"], "category": ["c", "c"],
                          "price": [1, 2], "total_keluar": [0, 0]})
        self.assertEqual(float(A.best_sellers(m, 5)["share"].sum()), 0.0)
        self.assertTrue(A.best_sellers(m, 0).empty)

    def test_classify(self):
        self.assertEqual(A.classify_turnover(2.0, 5), "Cepat")
        self.assertEqual(A.classify_turnover(1.0, 5), "Sedang")
        self.assertEqual(A.classify_turnover(0.99, 5), "Lambat")
        self.assertEqual(A.classify_turnover(5, 0), "Tidak bergerak")


def _trans(rows):
    """rows: [(tanggal, jenis, jumlah)] -> DataFrame transaksi minimal."""
    return pd.DataFrame(rows, columns=["tanggal", "jenis_transaksi", "jumlah"]).assign(
        tanggal=lambda d: pd.to_datetime(d["tanggal"]))


class Fitur13HariTertinggiTerendah(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data, cls.master, cls.trans = load()

    def test_data_asli_tertinggi_dan_terendah_sesuai_perhitungan_independen(self):
        daily = A.daily_series(self.trans)
        ext = A.daily_extremes(daily)
        k = self.trans[self.trans["jenis_transaksi"] == "KELUAR"]
        per_hari = k.groupby(k["tanggal"].dt.normalize())["jumlah"].sum()
        semua = pd.date_range(self.trans["tanggal"].min().normalize(), self.trans["tanggal"].max().normalize(), freq="D")
        per_hari = per_hari.reindex(semua, fill_value=0)  # seluruh periode, hari kosong = 0
        self.assertEqual(ext["tertinggi"]["kuantitas"], int(per_hari.max()))
        self.assertEqual(ext["tertinggi"]["tanggal"], per_hari.idxmax())
        self.assertEqual(ext["terendah"]["kuantitas"], int(per_hari.min()))
        self.assertEqual(ext["terendah"]["tanggal"], per_hari.idxmin())
        self.assertEqual(ext["terendah"]["hari"], A.HARI[per_hari.idxmin().dayofweek])
        self.assertEqual(len(daily), A.period_days(self.trans))
        self.assertLessEqual(ext["terendah"]["kuantitas"], ext["tertinggi"]["kuantitas"])

    def test_tertinggi_dan_terendah_sederhana(self):
        t = _trans([("2026-01-01", "KELUAR", 5), ("2026-01-02", "KELUAR", 9), ("2026-01-03", "KELUAR", 2)])
        ext = A.daily_extremes(A.daily_series(t))
        self.assertEqual((ext["tertinggi"]["tanggal"], ext["tertinggi"]["hari"], ext["tertinggi"]["kuantitas"]),
                         (pd.Timestamp("2026-01-02"), "Jumat", 9))
        self.assertEqual((ext["terendah"]["tanggal"], ext["terendah"]["hari"], ext["terendah"]["kuantitas"]),
                         (pd.Timestamp("2026-01-03"), "Sabtu", 2))

    def test_hari_tanpa_transaksi_keluar_dihitung_nol_di_tengah_periode(self):
        # 2 Jan tidak ada transaksi sama sekali -> 0 unit dan harus jadi hari terendah
        t = _trans([("2026-01-01", "KELUAR", 4), ("2026-01-03", "KELUAR", 6)])
        daily = A.daily_series(t)
        self.assertEqual(len(daily), 3)
        ext = A.daily_extremes(daily)
        self.assertEqual(ext["terendah"]["kuantitas"], 0)
        self.assertEqual(ext["terendah"]["tanggal"], pd.Timestamp("2026-01-02"))
        self.assertAlmostEqual(daily["kuantitas"].mean(), 10 / 3)  # rata-rata memasukkan hari 0

    def test_hari_hanya_ada_transaksi_masuk_dihitung_nol_keluar(self):
        # 3 Jan hanya MASUK -> unit KELUAR = 0 dan hari itu masuk periode
        t = _trans([("2026-01-01", "KELUAR", 4), ("2026-01-02", "KELUAR", 3), ("2026-01-03", "MASUK", 50)])
        ext = A.daily_extremes(A.daily_series(t))
        self.assertEqual(ext["terendah"]["kuantitas"], 0)
        self.assertEqual(ext["terendah"]["tanggal"], pd.Timestamp("2026-01-03"))

    def test_nilai_sama_memakai_tanggal_paling_awal_dan_melaporkan_jumlahnya(self):
        t = _trans([("2026-01-01", "KELUAR", 3), ("2026-01-02", "KELUAR", 3), ("2026-01-03", "KELUAR", 8), ("2026-01-04", "KELUAR", 8)])
        ext = A.daily_extremes(A.daily_series(t))
        self.assertEqual(ext["terendah"]["tanggal"], pd.Timestamp("2026-01-01"))
        self.assertEqual(ext["terendah"]["jumlah_hari_sama"], 2)
        self.assertEqual(ext["tertinggi"]["tanggal"], pd.Timestamp("2026-01-03"))
        self.assertEqual(ext["tertinggi"]["jumlah_hari_sama"], 2)

    def test_satu_hari_dan_data_kosong(self):
        one = A.daily_extremes(A.daily_series(_trans([("2026-01-01", "KELUAR", 7)])))
        self.assertEqual(one["tertinggi"]["tanggal"], one["terendah"]["tanggal"])
        self.assertIsNone(A.daily_extremes(A.daily_series(_trans([]))))
        self.assertIsNone(A.daily_extremes(None))

    def test_semua_nol_tidak_error(self):
        t = _trans([("2026-01-01", "MASUK", 5), ("2026-01-02", "MASUK", 5)])
        ext = A.daily_extremes(A.daily_series(t))
        self.assertEqual((ext["tertinggi"]["kuantitas"], ext["terendah"]["kuantitas"]), (0, 0))
        self.assertEqual(ext["terendah"]["jumlah_hari_sama"], 2)


BB = pd.DataFrame({
    "material_id": ["BB1", "BB2", "BB3"],
    "material_name": ["Tepung", "Selai", "Telur"],
    "unit": ["gram", "gram", "pcs"],
    "total_keluar": [100, 50, 0],
    "stok_akhir": [10, 5, 3],
})


class Fitur15PerbandinganHarga(unittest.TestCase):
    def test_harga_naik(self):
        c = A.price_change(100, 125)
        self.assertEqual((c["status"], c["selisih"], c["persen"], c["valid"]), (A.PRICE_UP, 25.0, 25.0, True))

    def test_harga_turun(self):
        c = A.price_change(200, 150)
        self.assertEqual((c["status"], c["selisih"], c["persen"]), (A.PRICE_DOWN, -50.0, -25.0))

    def test_harga_tetap(self):
        c = A.price_change(300, 300)
        self.assertEqual((c["status"], c["selisih"], c["persen"], c["valid"]), (A.PRICE_SAME, 0.0, 0.0, True))

    def test_rumus_persen_desimal(self):
        self.assertAlmostEqual(A.price_change(80, 100)["persen"], 25.0)
        self.assertAlmostEqual(A.price_change(3, 4)["persen"], 100 / 3)

    def test_harga_awal_nol_tidak_membagi_nol(self):
        for bad in (0, 0.0, -5, None, "abc", float("nan"), float("inf"), True):
            with self.subTest(harga_awal=bad):
                c = A.price_change(bad, 10)
                self.assertEqual(c["status"], A.PRICE_INVALID)
                self.assertFalse(c["valid"])
                self.assertIsNone(c["persen"])
                self.assertIsNone(c["selisih"])
                self.assertIn("Harga awal", c["pesan"])

    def test_harga_baru_tidak_valid(self):
        for bad in (0, -1, None, "x", float("nan"), float("inf")):
            with self.subTest(harga_baru=bad):
                c = A.price_change(100, bad)
                self.assertEqual(c["status"], A.PRICE_INVALID)
                self.assertIsNone(c["persen"])
                self.assertIn("Harga baru", c["pesan"])

    def test_angka_dalam_bentuk_teks_numerik_diterima(self):
        self.assertEqual(A.price_change("100", "110")["status"], A.PRICE_UP)

    def test_tabel_perbandingan_hanya_bahan_yang_diisi_dan_urut_dataset(self):
        comp = A.price_comparison_table(BB, {"BB2": 10, "BB1": 100}, {"BB2": 5, "BB1": 120})
        self.assertEqual(list(comp["material_id"]), ["BB1", "BB2"])
        self.assertEqual(list(comp["status"]), [A.PRICE_UP, A.PRICE_DOWN])
        self.assertEqual(list(comp.columns), A.PRICE_TABLE_COLUMNS)
        self.assertTrue(A.price_comparison_table(BB, {}, {}).empty)

    def test_tabel_menandai_baris_tidak_valid_dengan_keterangan(self):
        comp = A.price_comparison_table(BB, {"BB1": 0, "BB2": 10}, {"BB1": 50, "BB2": 10})
        r1, r2 = comp.iloc[0], comp.iloc[1]
        self.assertEqual(r1["status"], A.PRICE_INVALID)
        self.assertTrue(pd.isna(r1["persen"]))
        self.assertNotEqual(r1["keterangan"], "")
        self.assertEqual(r2["status"], A.PRICE_SAME)
        self.assertEqual(r2["keterangan"], "")

    def test_dampak_biaya_sebelum_sesudah_selisih_persen(self):
        # BB1: 100 x 100 = 10.000 -> 120 x 100 = 12.000 ; BB2: 10 x 50 = 500 -> 5 x 50 = 250
        imp = A.cost_impact(BB, {"BB1": 100, "BB2": 10}, {"BB1": 120, "BB2": 5})
        self.assertEqual(list(imp["biaya_sebelum"]), [10000.0, 500.0])
        self.assertEqual(list(imp["biaya_sesudah"]), [12000.0, 250.0])
        self.assertEqual(list(imp["selisih_biaya"]), [2000.0, -250.0])
        self.assertAlmostEqual(imp.iloc[0]["persen_biaya"], 20.0)
        self.assertAlmostEqual(imp.iloc[1]["persen_biaya"], -50.0)
        tot = A.cost_impact_summary(imp)
        self.assertEqual((tot["sebelum"], tot["sesudah"], tot["selisih"]), (10500.0, 12250.0, 1750.0))
        self.assertAlmostEqual(tot["persen"], 1750 / 10500 * 100)
        self.assertEqual(tot["jumlah_bahan"], 2)

    def test_dampak_biaya_mengabaikan_baris_tidak_valid(self):
        imp = A.cost_impact(BB, {"BB1": 0, "BB2": 10}, {"BB1": 120, "BB2": 20})
        self.assertEqual(list(imp["material_id"]), ["BB2"])
        tot = A.cost_impact_summary(imp)
        self.assertEqual((tot["sebelum"], tot["sesudah"]), (500.0, 1000.0))

    def test_dampak_biaya_pemakaian_nol_tidak_membagi_nol(self):
        imp = A.cost_impact(BB, {"BB3": 1000}, {"BB3": 2000})  # total_keluar BB3 = 0
        self.assertEqual(imp.iloc[0]["biaya_sebelum"], 0.0)
        self.assertTrue(pd.isna(imp.iloc[0]["persen_biaya"]))
        tot = A.cost_impact_summary(imp)
        self.assertIsNone(tot["persen"])
        self.assertEqual(tot["selisih"], 0.0)

    def test_dampak_biaya_kosong(self):
        imp = A.cost_impact(BB, {}, {})
        self.assertTrue(imp.empty)
        self.assertEqual(list(imp.columns), A.IMPACT_COLUMNS)
        tot = A.cost_impact_summary(imp)
        self.assertEqual((tot["sebelum"], tot["sesudah"], tot["selisih"], tot["persen"], tot["jumlah_bahan"]), (0.0, 0.0, 0.0, None, 0))

    def test_data_asli_selisih_biaya_konsisten_dengan_kalkulator_lama(self):
        data, _, _ = load()
        bb = data["bahan_baku"]
        ids = list(bb["material_id"][:3])
        base = {m: 100.0 for m in ids}
        new = {m: 130.0 for m in ids}
        imp = A.cost_impact(bb, base, new)
        lama_awal = A.material_cost_simulation(bb, base)["biaya_pemakaian"].sum()
        lama_baru = A.material_cost_simulation(bb, new)["biaya_pemakaian"].sum()
        tot = A.cost_impact_summary(imp)
        self.assertAlmostEqual(tot["sebelum"], lama_awal)
        self.assertAlmostEqual(tot["sesudah"], lama_baru)
        if lama_awal > 0:
            self.assertAlmostEqual(tot["persen"], 30.0)

    def test_kalkulator_biaya_lama_tidak_berubah(self):
        sim = A.material_cost_simulation(BB, {"BB1": 2, "BB2": 0, "BB9": 5})
        self.assertEqual(list(sim.columns), ["material_id", "material_name", "unit", "harga_per_satuan", "biaya_pemakaian", "nilai_stok_akhir"])
        self.assertEqual(list(sim["material_id"]), ["BB1", "BB2"])
        self.assertEqual(list(sim["biaya_pemakaian"]), [200.0, 0.0])
        self.assertEqual(list(sim["nilai_stok_akhir"]), [20.0, 0.0])
        self.assertTrue(A.material_cost_simulation(BB, {"BB1": -1}).empty)


class Structure(unittest.TestCase):
    def test_app_pages_exist_and_paths_unique(self):
        app = (ROOT / "app.py").read_text(encoding="utf-8")
        files = re.findall(r'st\.Page\("([^"]+)"', app)
        self.assertEqual(len(files), 10)
        for f in files:
            self.assertTrue((ROOT / f).is_file(), f"view hilang: {f}")
        paths = re.findall(r'url_path="([^"]+)"', app)
        self.assertEqual(len(paths), len(set(paths)))
        self.assertEqual(len(paths), 5)

    def test_required_files_present(self):
        for f in ["requirements.txt", "assets/style.css", ".streamlit/config.toml", "utils/data.py", "utils/state.py", "utils/ui.py"]:
            self.assertTrue((ROOT / f).is_file(), f)
        for k, spec in D.DATASETS.items():
            self.assertTrue((D.DATA_DIR / spec["file"]).is_file(), spec["file"])

    def test_dashboard_csv_match_backend_seed_source(self):
        src = ROOT.parent / "data" / "processed"
        import hashlib
        h = lambda p: hashlib.md5(p.read_bytes()).hexdigest()  # noqa: E731
        for name in ["dataset_bahan_baku_final.csv", "dataset_produk_jadi_final.csv", "dataset_stok_rokkus_final.csv"]:
            self.assertEqual(h(D.DATA_DIR / name), h(src / name), name)
        self.assertEqual(h(D.DATA_DIR / "transaksi_stok.csv"), h(ROOT.parent / "data" / "raw" / "transaksi_stok.csv"))


if __name__ == "__main__":
    unittest.main()

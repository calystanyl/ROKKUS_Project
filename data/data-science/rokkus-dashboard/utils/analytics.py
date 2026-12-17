"""Logika lima analisis Dashboard Analitik (tanpa Streamlit agar mudah diuji).

Seluruh angka dihitung dari CSV sintetis ROKKUS. Catatan metodologi:
- Dataset tidak punya kolom "penjualan"; stok KELUAR dipakai sebagai PROXY penjualan.
- Dataset bahan baku tidak punya kolom harga; tidak ada harga yang dikarang di sini.
  Perbandingan harga & dampak biaya hanya menghitung harga yang DIINPUT pengguna (simulasi).
"""
from __future__ import annotations

import math

import pandas as pd

HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]

# Ambang klasifikasi perputaran (kali per periode). Konvensi sederhana, bukan hasil pelatihan model.
TURNOVER_FAST = 2.0
TURNOVER_SLOW = 1.0
TURNOVER_ORDER = ["Cepat", "Sedang", "Lambat", "Tidak bergerak"]


# --------------------------------------------------------------------------- 1. Kondisi stok
def status_by_category(master: pd.DataFrame) -> pd.DataFrame:
    """Jumlah produk per kategori x status (Safe/Low/Empty)."""
    from .data import STATUS_ORDER

    g = master.groupby(["category", "status_stok"]).size().unstack(fill_value=0)
    for s in STATUS_ORDER:
        if s not in g:
            g[s] = 0
    return g[STATUS_ORDER]


def stock_ratio(master: pd.DataFrame) -> pd.DataFrame:
    """Rasio stok akhir terhadap min_stock (hanya produk dengan min_stock > 0)."""
    r = master[master["min_stock"] > 0].copy()
    r["rasio"] = (r["stok_akhir"] / r["min_stock"]).round(2)
    return r.sort_values(["rasio", "product_name"])


def attention_list(master: pd.DataFrame) -> pd.DataFrame:
    """Produk berstatus Low/Empty, diurutkan dari stok terendah."""
    a = master[master["status_stok"].isin(["Low", "Empty"])]
    return a.sort_values(["stok_akhir", "product_name"])[
        ["product_id", "product_name", "category", "stok_akhir", "min_stock", "status_stok"]
    ]


# --------------------------------------------------------------------------- 2. Produk terlaris
def best_sellers(master: pd.DataFrame, top_n: int = 10, categories: list[str] | None = None) -> pd.DataFrame:
    """Peringkat produk menurut total_keluar (proxy penjualan) + estimasi nilai (price x keluar)."""
    df = master if not categories else master[master["category"].isin(categories)]
    df = df[["product_id", "product_name", "category", "price", "total_keluar"]].copy()
    total = df["total_keluar"].sum()
    df["share"] = (df["total_keluar"] / total) if total > 0 else 0.0
    df["est_nilai"] = df["price"] * df["total_keluar"]
    df = df.sort_values(["total_keluar", "product_name"], ascending=[False, True])
    return df.head(max(int(top_n), 0)).reset_index(drop=True)


def category_outflow(master: pd.DataFrame) -> pd.DataFrame:
    g = master.groupby("category", as_index=False).agg(
        produk=("product_id", "count"), total_keluar=("total_keluar", "sum"))
    return g.sort_values("total_keluar", ascending=False).reset_index(drop=True)


# --------------------------------------------------------------------------- 3. Pola harian
def period_days(trans: pd.DataFrame) -> int:
    """Jumlah hari kalender pada periode transaksi (inklusif)."""
    if trans.empty:
        return 0
    return int((trans["tanggal"].dt.normalize().max() - trans["tanggal"].dt.normalize().min()).days) + 1


def daily_series(trans: pd.DataFrame, kind: str = "KELUAR") -> pd.DataFrame:
    """Kuantitas per hari kalender; hari tanpa transaksi diisi 0 agar rata-rata tidak bias."""
    cols = ["tanggal", "kuantitas", "hari"]
    if trans.empty:
        return pd.DataFrame(columns=cols)
    k = trans[trans["jenis_transaksi"] == kind]
    day = trans["tanggal"].dt.normalize()
    full = pd.date_range(day.min(), day.max(), freq="D")
    s = k.groupby(k["tanggal"].dt.normalize())["jumlah"].sum().reindex(full, fill_value=0)
    out = s.rename("kuantitas").rename_axis("tanggal").reset_index()
    out["hari"] = out["tanggal"].dt.dayofweek.map(lambda i: HARI[i])
    return out


def weekday_profile(daily: pd.DataFrame) -> pd.DataFrame:
    """Rata-rata kuantitas per nama hari (urut Senin..Minggu)."""
    if daily.empty:
        return pd.DataFrame(columns=["hari", "rata_rata", "jumlah_hari"])
    g = daily.groupby("hari")["kuantitas"].agg(rata_rata="mean", jumlah_hari="count").reindex(HARI).dropna()
    g["rata_rata"] = g["rata_rata"].round(2)
    g["jumlah_hari"] = g["jumlah_hari"].astype(int)
    return g.reset_index()


def weekend_vs_weekday(daily: pd.DataFrame) -> dict:
    if daily.empty:
        return {"weekday": 0.0, "weekend": 0.0}
    we = daily["hari"].isin(["Sabtu", "Minggu"])
    f = lambda s: float(s.mean()) if len(s) else 0.0  # noqa: E731
    return {"weekday": round(f(daily.loc[~we, "kuantitas"]), 2), "weekend": round(f(daily.loc[we, "kuantitas"]), 2)}


def _plain_number(v):
    """Angka numpy -> angka Python (int bila bulat) agar mudah diformat & dibandingkan."""
    f = float(v)
    return int(f) if f.is_integer() else f


def daily_extremes(daily: pd.DataFrame) -> dict | None:
    """Hari dengan kuantitas tertinggi & terendah dari SELURUH baris `daily`.

    `daily` sebaiknya hasil `daily_series` sehingga hari tanpa transaksi (0 unit) ikut dihitung.
    Bila beberapa hari bernilai sama, yang dikembalikan adalah tanggal paling awal;
    `jumlah_hari_sama` memberi tahu berapa hari yang memiliki nilai tersebut.
    Mengembalikan None bila data kosong.
    """
    if daily is None or daily.empty:
        return None
    d = daily.reset_index(drop=True)
    q = d["kuantitas"]

    def pick(i: int) -> dict:
        row = d.loc[i]
        return {
            "tanggal": row["tanggal"],
            "hari": row["hari"],
            "kuantitas": _plain_number(row["kuantitas"]),
            "jumlah_hari_sama": int((q == row["kuantitas"]).sum()),
        }

    return {"tertinggi": pick(q.idxmax()), "terendah": pick(q.idxmin())}


# --------------------------------------------------------------------------- 4. Perputaran stok
def classify_turnover(ratio: float, total_keluar: float) -> str:
    if total_keluar <= 0:
        return "Tidak bergerak"
    if ratio >= TURNOVER_FAST:
        return "Cepat"
    if ratio >= TURNOVER_SLOW:
        return "Sedang"
    return "Lambat"


def turnover_table(master: pd.DataFrame, days: int) -> pd.DataFrame:
    """Rasio perputaran = total_keluar / rata-rata stok ((awal+akhir)/2).

    Bila rata-rata stok 0 rasio tidak terdefinisi (NaN), bukan angka tak hingga.
    days_cover = stok_akhir / (total_keluar / days): perkiraan hari stok akhir bertahan.
    """
    d = master[["product_id", "product_name", "category", "stok_awal", "stok_akhir", "total_keluar"]].copy()
    d["rata_stok"] = (d["stok_awal"] + d["stok_akhir"]) / 2
    d["rasio"] = (d["total_keluar"] / d["rata_stok"].where(d["rata_stok"] > 0)).round(2)
    per_hari = d["total_keluar"] / days if days > 0 else pd.Series(0.0, index=d.index)
    d["hari_bertahan"] = (d["stok_akhir"] / per_hari.where(per_hari > 0)).round(1)
    d["kecepatan"] = [classify_turnover(r if pd.notna(r) else 0.0, k) for r, k in zip(d["rasio"], d["total_keluar"])]
    return d.sort_values(["rasio", "product_name"], ascending=[False, True], na_position="last").reset_index(drop=True)


# --------------------------------------------------------------------------- 5. Harga bahan baku
def has_price_column(bb: pd.DataFrame) -> bool:
    return any(c.lower() in {"harga", "harga_per_unit", "price", "unit_price"} for c in bb.columns)


def material_cost_simulation(bb: pd.DataFrame, prices: dict) -> pd.DataFrame:
    """Simulasi biaya dari harga per satuan yang DIINPUT pengguna (bukan data nyata).

    prices: {material_id: harga_per_satuan}. Bahan tanpa harga dilewati.
    """
    rows = []
    for _, r in bb.iterrows():
        p = prices.get(r["material_id"])
        if p is None or pd.isna(p) or p < 0:
            continue
        rows.append({
            "material_id": r["material_id"], "material_name": r["material_name"], "unit": r["unit"],
            "harga_per_satuan": float(p),
            "biaya_pemakaian": float(p) * float(r["total_keluar"]),
            "nilai_stok_akhir": float(p) * float(r["stok_akhir"]),
        })
    return pd.DataFrame(rows, columns=["material_id", "material_name", "unit", "harga_per_satuan",
                                       "biaya_pemakaian", "nilai_stok_akhir"])


# --- 5b. Simulasi perbandingan harga & dampak biaya (semua harga = input pengguna, BUKAN data aktual)
PRICE_UP, PRICE_DOWN, PRICE_SAME, PRICE_INVALID = "Naik", "Turun", "Tetap", "Tidak valid"


def _to_price(v) -> float | None:
    """Ubah input menjadi float; None bila bukan angka hingga (None, teks, NaN, inf, bool)."""
    if v is None or isinstance(v, bool):
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if (math.isnan(f) or math.isinf(f)) else f


def price_change(harga_awal, harga_baru) -> dict:
    """Perubahan satu harga: selisih nominal, persen = (baru - awal) / awal x 100, dan status.

    Harga awal harus > 0 (menghindari pembagian nol); harga baru juga harus > 0, sama seperti
    kalkulator biaya yang menganggap 0 sebagai "belum diisi". Input tidak valid -> status
    "Tidak valid", selisih/persen None, dan `pesan` berisi alasannya.
    """
    base, new = _to_price(harga_awal), _to_price(harga_baru)
    out = {"harga_awal": base, "harga_baru": new, "selisih": None, "persen": None,
           "status": PRICE_INVALID, "valid": False, "pesan": ""}
    if base is None or base <= 0:
        out["pesan"] = "Harga awal harus berupa angka lebih dari 0 (persentase tidak dapat dihitung)."
        return out
    if new is None or new <= 0:
        out["pesan"] = "Harga baru harus berupa angka lebih dari 0."
        return out
    if math.isclose(new, base, rel_tol=0.0, abs_tol=1e-9):
        selisih, persen, status = 0.0, 0.0, PRICE_SAME
    else:
        selisih = new - base
        persen = selisih / base * 100
        status = PRICE_UP if selisih > 0 else PRICE_DOWN
    out.update(selisih=selisih, persen=persen, status=status, valid=True)
    return out


PRICE_TABLE_COLUMNS = ["material_id", "material_name", "unit", "harga_awal", "harga_baru",
                       "selisih", "persen", "status", "keterangan"]


def price_comparison_table(bb: pd.DataFrame, baseline: dict, new: dict) -> pd.DataFrame:
    """Satu baris per bahan baku yang punya input harga awal dan/atau harga baru.

    baseline / new: {material_id: harga}. Urutan baris mengikuti dataset bahan baku.
    """
    rows = []
    for _, r in bb.iterrows():
        mid = r["material_id"]
        if mid not in baseline and mid not in new:
            continue
        c = price_change(baseline.get(mid), new.get(mid))
        rows.append({
            "material_id": mid, "material_name": r["material_name"], "unit": r["unit"],
            "harga_awal": c["harga_awal"], "harga_baru": c["harga_baru"],
            "selisih": c["selisih"], "persen": c["persen"], "status": c["status"], "keterangan": c["pesan"],
        })
    return pd.DataFrame(rows, columns=PRICE_TABLE_COLUMNS)


IMPACT_COLUMNS = ["material_id", "material_name", "unit", "pemakaian", "harga_awal", "harga_baru",
                  "biaya_sebelum", "biaya_sesudah", "selisih_biaya", "persen_biaya"]


def cost_impact(bb: pd.DataFrame, baseline: dict, new: dict) -> pd.DataFrame:
    """Estimasi biaya pemakaian sebelum/sesudah perubahan harga = harga x total_keluar (periode data).

    Hanya bahan dengan pasangan harga VALID yang dihitung; baris tidak valid dilewati
    (alasannya tampil di tabel perbandingan harga).
    """
    comp = price_comparison_table(bb, baseline, new)
    comp = comp[comp["status"] != PRICE_INVALID]
    if comp.empty:
        return pd.DataFrame(columns=IMPACT_COLUMNS)
    pakai = bb.set_index("material_id")["total_keluar"]
    d = comp[["material_id", "material_name", "unit", "harga_awal", "harga_baru"]].copy()
    d["pemakaian"] = d["material_id"].map(pakai).astype(float)
    d["biaya_sebelum"] = d["harga_awal"] * d["pemakaian"]
    d["biaya_sesudah"] = d["harga_baru"] * d["pemakaian"]
    d["selisih_biaya"] = d["biaya_sesudah"] - d["biaya_sebelum"]
    d["persen_biaya"] = d["selisih_biaya"] / d["biaya_sebelum"].where(d["biaya_sebelum"] > 0) * 100
    return d[IMPACT_COLUMNS].reset_index(drop=True)


def cost_impact_summary(impact: pd.DataFrame) -> dict:
    """Total biaya sebelum/sesudah, selisih, dan persen perubahan (None bila biaya sebelum 0)."""
    sebelum = float(impact["biaya_sebelum"].sum()) if len(impact) else 0.0
    sesudah = float(impact["biaya_sesudah"].sum()) if len(impact) else 0.0
    selisih = sesudah - sebelum
    return {"jumlah_bahan": int(len(impact)), "sebelum": sebelum, "sesudah": sesudah,
            "selisih": selisih, "persen": (selisih / sebelum * 100) if sebelum > 0 else None}

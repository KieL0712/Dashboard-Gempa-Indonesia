"""Analisis katalog gempa: kelas kedalaman, tren harian, dan hukum Gutenberg-Richter."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

ZONA_WAKTU = "Asia/Jakarta"

# Klasifikasi kedalaman yang dipakai BMKG
BATAS_KEDALAMAN = [-np.inf, 60, 300, np.inf]
LABEL_KEDALAMAN = ["Dangkal (<60 km)", "Menengah (60-300 km)", "Dalam (>300 km)"]


def kelas_kedalaman(kedalaman_km: pd.Series) -> pd.Series:
    return pd.cut(kedalaman_km, bins=BATAS_KEDALAMAN, labels=LABEL_KEDALAMAN, right=False)


def ke_wib(waktu_utc: pd.Series) -> pd.Series:
    return waktu_utc.dt.tz_convert(ZONA_WAKTU)


def jumlah_harian(df: pd.DataFrame, kolom_waktu: str = "waktu_utc") -> pd.DataFrame:
    """Jumlah gempa per hari (WIB), termasuk hari tanpa gempa, plus rata-rata bergerak 7 hari."""
    if df.empty:
        return pd.DataFrame(columns=["tanggal", "jumlah", "rata7"])
    tanggal = ke_wib(df[kolom_waktu]).dt.tz_localize(None).dt.normalize()
    hitung = tanggal.value_counts().sort_index()
    rentang = pd.date_range(hitung.index.min(), hitung.index.max(), freq="D")
    hitung = hitung.reindex(rentang, fill_value=0)
    out = pd.DataFrame({"tanggal": rentang, "jumlah": hitung.to_numpy()})
    out["rata7"] = out["jumlah"].rolling(7, min_periods=1).mean()
    return out


# ------------------------------------------------------------- Gutenberg-Richter
def distribusi_magnitudo(mags: np.ndarray, dm: float = 0.1) -> pd.DataFrame:
    """Frekuensi magnitudo per bin `dm`: non-kumulatif dan kumulatif N(>=M)."""
    mags = np.asarray(mags, dtype=float)
    mags = mags[~np.isnan(mags)]
    if mags.size == 0:
        return pd.DataFrame(columns=["magnitudo", "jumlah", "kumulatif"])
    m = np.floor(mags / dm + 0.5) * dm  # pembulatan setengah ke atas, sama dengan versi JavaScript
    bins = np.round(np.arange(m.min(), m.max() + dm / 2, dm), 6)
    jumlah = np.array([np.sum(np.isclose(m, b)) for b in bins])
    kumulatif = jumlah[::-1].cumsum()[::-1]
    return pd.DataFrame({"magnitudo": bins, "jumlah": jumlah, "kumulatif": kumulatif})


def mc_kurvatur_maks(mags: np.ndarray, dm: float = 0.1, koreksi: float = 0.2) -> float:
    """Magnitudo kelengkapan (Mc) dengan metode kurvatur maksimum (Wiemer & Wyss, 2000).

    Mc = bin dengan frekuensi non-kumulatif terbanyak, ditambah koreksi +0,2
    (Woessner & Wiemer, 2005) karena metode ini cenderung meremehkan Mc.
    """
    fmd = distribusi_magnitudo(mags, dm)
    if fmd.empty:
        return float("nan")
    puncak = fmd.loc[fmd["jumlah"].idxmax(), "magnitudo"]
    return float(np.round(puncak + koreksi, 6))


@dataclass
class HasilB:
    b: float
    sigma_b: float
    a: float
    mc: float
    n: int


def nilai_b(mags: np.ndarray, mc: float, dm: float = 0.1, n_min: int = 50) -> HasilB | None:
    """Estimasi b-value dengan maximum likelihood (Aki, 1965; koreksi bin Utsu, 1965).

    b = log10(e) / (mean(M) - (Mc - dm/2)), galat baku menurut Shi & Bolt (1982).
    Mengembalikan None bila gempa di atas Mc kurang dari `n_min`.
    """
    mags = np.asarray(mags, dtype=float)
    m = mags[mags >= mc - 1e-9]
    n = m.size
    if n < n_min:
        return None
    rata = m.mean()
    b = np.log10(np.e) / (rata - (mc - dm / 2))
    sigma_b = 2.3 * b**2 * np.sqrt(np.sum((m - rata) ** 2) / (n * (n - 1)))
    a = np.log10(n) + b * mc
    return HasilB(b=float(b), sigma_b=float(sigma_b), a=float(a), mc=float(mc), n=int(n))


# ------------------------------------------------------------- energi dan gempa susulan
TON_TNT_JOULE = 4.184e9


def energi_joule(magnitudo):
    """Energi seismik yang dipancarkan (Gutenberg & Richter, 1956): log10 E = 1.5 M + 4.8."""
    return 10 ** (1.5 * np.asarray(magnitudo, dtype=float) + 4.8)


def jendela_susulan(magnitudo: float) -> tuple[float, float]:
    """Jendela ruang (km) dan waktu (hari) gempa susulan menurut Gardner & Knopoff (1974)."""
    jarak = 10 ** (0.1238 * magnitudo + 0.983)
    if magnitudo >= 6.5:
        hari = 10 ** (0.032 * magnitudo + 2.7389)
    else:
        hari = 10 ** (0.5409 * magnitudo - 0.547)
    return float(jarak), float(hari)


def gempa_susulan(df: pd.DataFrame, indeks) -> pd.DataFrame:
    """Gempa dalam jendela Gardner-Knopoff setelah gempa `indeks` yang magnitudonya lebih kecil."""
    from .wilayah import jarak_km
    utama = df.loc[indeks]
    jarak_maks, hari_maks = jendela_susulan(utama["magnitudo"])
    selang = (df["waktu_utc"] - utama["waktu_utc"]).dt.total_seconds() / 86400
    dekat = jarak_km(utama["lat"], utama["lon"], df["lat"].to_numpy(), df["lon"].to_numpy())
    pilih = ((selang > 0) & (selang <= hari_maks) & (dekat <= jarak_maks)
             & (df["magnitudo"] < utama["magnitudo"]))
    return df[pilih.to_numpy()]

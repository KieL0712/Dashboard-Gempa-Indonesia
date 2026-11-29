"""Menyusun data untuk antarmuka web: katalog yang sudah diperkaya, feed BMKG, dan peta dasar."""
from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from functools import lru_cache

import numpy as np
import pandas as pd

from . import kota as kota_mod
from .wilayah import DATA, atribusi, jarak_km, nama_tampil, terjemah_tempat

KOLOM_KATALOG = ["id", "t", "lat", "lon", "d", "m", "mt", "tempat", "prov", "pulau", "zona",
                 "darat", "jd", "negara", "kota", "jk", "url", "tsu"]


def _bulat(x, n=2):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), n)


def _kota_terdekat(lat, lon):
    d = jarak_km(np.asarray(lat)[:, None], np.asarray(lon)[:, None],
                 kota_mod._LAT[None, :], kota_mod._LON[None, :])
    j = d.argmin(axis=1)
    return [kota_mod.KOTA[i][0] for i in j], d[np.arange(len(j)), j]


def katalog_ke_kolom(df: pd.DataFrame) -> dict:
    """DataFrame katalog USGS -> {"kolom": [...], "baris": [[...], ...]} yang ringkas."""
    if df is None or df.empty:
        return {"kolom": KOLOM_KATALOG, "baris": []}
    atr = atribusi(df["lat"].to_numpy(), df["lon"].to_numpy())
    nama_kota, jarak_kota = _kota_terdekat(df["lat"].to_numpy(), df["lon"].to_numpy())
    epoch = pd.Timestamp("1970-01-01", tz="UTC")
    waktu_ms = ((df["waktu_utc"] - epoch) // pd.Timedelta(milliseconds=1)).to_numpy()
    baris = []
    for i, r in enumerate(df.itertuples(index=False)):
        a = atr[i]
        baris.append([
            r.id, int(waktu_ms[i]), _bulat(r.lat, 3), _bulat(r.lon, 3), _bulat(r.kedalaman_km, 1),
            _bulat(r.magnitudo, 1), r.tipe_magnitudo, terjemah_tempat(r.lokasi),
            nama_tampil(a.provinsi), a.pulau, a.zona, int(a.di_darat), _bulat(a.jarak_darat_km, 0),
            a.negara, nama_kota[i], _bulat(jarak_kota[i], 0), r.url, int(bool(r.tsunami)),
        ])
    return {"kolom": KOLOM_KATALOG, "baris": baris}


def bmkg_ke_daftar(df: pd.DataFrame | None) -> list[dict]:
    if df is None or df.empty:
        return []
    atr = atribusi(df["lat"].to_numpy(), df["lon"].to_numpy())
    nama_kota, jarak_kota = _kota_terdekat(df["lat"].to_numpy(), df["lon"].to_numpy())
    out = []
    for i, r in enumerate(df.itertuples(index=False)):
        a = atr[i]
        out.append({
            "t": int(r.waktu_utc.timestamp() * 1000), "lat": r.lat, "lon": r.lon,
            "m": _bulat(r.magnitudo, 1), "d": _bulat(r.kedalaman_km, 0), "wilayah": r.wilayah,
            "potensi": r.potensi, "dirasakan": r.dirasakan if r.dirasakan not in ("", "-") else None,
            "shakemap": r.shakemap_url, "prov": nama_tampil(a.provinsi), "pulau": a.pulau,
            "zona": a.zona, "darat": int(a.di_darat), "jd": _bulat(a.jarak_darat_km, 0),
            "kota": nama_kota[i], "jk": _bulat(jarak_kota[i], 0),
        })
    return out


@lru_cache(maxsize=1)
def peta_dasar() -> dict:
    baca = lambda n: json.loads((DATA / n).read_text(encoding="utf-8"))  # noqa: E731
    return {"daratan": baca("daratan.geojson"), "provinsi": baca("provinsi.geojson"),
            "lempeng": baca("lempeng.geojson")}


def susun(katalog: pd.DataFrame | None, bmkg: dict, galat: dict, hari: int, mag_min: float,
          diambil: datetime | None = None) -> dict:
    return {
        "versi": 1,
        "diambil": (diambil or datetime.now(timezone.utc)).isoformat(),
        "katalog": katalog_ke_kolom(katalog),
        "periode_hari": hari,
        "mag_min": mag_min,
        "bmkg": {k: bmkg_ke_daftar(v) for k, v in bmkg.items()},
        "galat": galat,
        "kota": [{"nama": n, "lat": la, "lon": lo, "zona": z} for n, la, lo, z in kota_mod.KOTA],
        "peta": peta_dasar(),
    }

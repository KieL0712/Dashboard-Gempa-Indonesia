"""Pengambilan dan parsing data gempa dari BMKG dan USGS.

Fungsi `parse_*` hanya mengubah payload JSON menjadi DataFrame, sehingga bisa
diuji tanpa koneksi internet. Fungsi `fetch_*` yang melakukan request HTTP.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd
import requests

BMKG_BASE = "https://data.bmkg.go.id/DataMKG/TEWS/"
BMKG_FEEDS = {
    "terbaru": "autogempa.json",      # 1 gempa terbaru
    "terkini": "gempaterkini.json",   # 15 gempa M 5,0+ terakhir
    "dirasakan": "gempadirasakan.json",  # 15 gempa dirasakan terakhir
}
USGS_URL = "https://earthquake.usgs.gov/fdsnws/event/1/query"

# Kotak batas wilayah Indonesia (sedikit dilebarkan agar zona subduksi tercakup)
INDONESIA_BBOX = {
    "minlatitude": -11.5,
    "maxlatitude": 6.5,
    "minlongitude": 94.5,
    "maxlongitude": 141.5,
}

HEADERS = {"User-Agent": "Dashboard-Gempa-Indonesia/1.0 (portofolio data science)"}
TIMEOUT = 20

# Untuk pengembangan offline: arahkan ke folder berisi autogempa.json,
# gempaterkini.json, gempadirasakan.json, dan usgs.geojson.
SAMPLE_DIR_ENV = "GEMPA_SAMPLE_DIR"

KOLOM_BMKG = [
    "waktu_utc", "lat", "lon", "magnitudo", "kedalaman_km",
    "wilayah", "potensi", "dirasakan", "shakemap_url",
]
KOLOM_USGS = [
    "id", "waktu_utc", "lat", "lon", "kedalaman_km", "magnitudo",
    "tipe_magnitudo", "lokasi", "tsunami", "status", "url",
]


def _sample_dir() -> Path | None:
    value = os.environ.get(SAMPLE_DIR_ENV)
    return Path(value) if value else None


def _get_json(url: str, params: dict | None = None) -> dict:
    resp = requests.get(url, params=params, headers=HEADERS, timeout=TIMEOUT)
    resp.raise_for_status()
    return resp.json()


# --------------------------------------------------------------------------- BMKG
def _angka(teks) -> float:
    """'10 km' -> 10.0, '5.6' -> 5.6; nilai kosong -> NaN."""
    if teks is None:
        return float("nan")
    try:
        return float(str(teks).replace("km", "").replace(",", ".").strip())
    except ValueError:
        return float("nan")


def parse_bmkg(payload: dict) -> pd.DataFrame:
    """Ubah payload BMKG (autogempa / gempaterkini / gempadirasakan) ke DataFrame."""
    gempa = payload.get("Infogempa", {}).get("gempa", [])
    if isinstance(gempa, dict):  # autogempa.json berisi satu objek, bukan list
        gempa = [gempa]

    baris = []
    for g in gempa:
        lat, lon = (float(x) for x in g["Coordinates"].split(","))
        shakemap = g.get("Shakemap")
        baris.append({
            "waktu_utc": pd.to_datetime(g["DateTime"], utc=True),
            "lat": lat,
            "lon": lon,
            "magnitudo": _angka(g.get("Magnitude")),
            "kedalaman_km": _angka(g.get("Kedalaman")),
            "wilayah": g.get("Wilayah", ""),
            "potensi": g.get("Potensi", ""),
            "dirasakan": g.get("Dirasakan", ""),
            "shakemap_url": BMKG_BASE + shakemap if shakemap else None,
        })
    df = pd.DataFrame(baris, columns=KOLOM_BMKG)
    return df.sort_values("waktu_utc", ascending=False, ignore_index=True)


def fetch_bmkg(feed: str) -> pd.DataFrame:
    """Ambil salah satu feed BMKG: 'terbaru', 'terkini', atau 'dirasakan'."""
    nama_file = BMKG_FEEDS[feed]
    sample = _sample_dir()
    if sample is not None:
        payload = json.loads((sample / nama_file).read_text(encoding="utf-8"))
    else:
        payload = _get_json(BMKG_BASE + nama_file)
    return parse_bmkg(payload)


# --------------------------------------------------------------------------- USGS
def parse_usgs(payload: dict) -> pd.DataFrame:
    """Ubah GeoJSON USGS FDSN menjadi DataFrame (hanya event bertipe 'earthquake')."""
    baris = []
    for f in payload.get("features", []):
        p = f.get("properties", {})
        if p.get("type", "earthquake") != "earthquake" or p.get("mag") is None:
            continue
        lon, lat, depth = f["geometry"]["coordinates"][:3]
        baris.append({
            "id": f.get("id"),
            "waktu_utc": pd.to_datetime(p["time"], unit="ms", utc=True),
            "lat": lat,
            "lon": lon,
            "kedalaman_km": depth,
            "magnitudo": float(p["mag"]),
            "tipe_magnitudo": p.get("magType"),
            "lokasi": p.get("place"),
            "tsunami": bool(p.get("tsunami", 0)),
            "status": p.get("status"),
            "url": p.get("url"),
        })
    df = pd.DataFrame(baris, columns=KOLOM_USGS)
    return df.sort_values("waktu_utc", ascending=False, ignore_index=True)


def fetch_usgs(hari: int = 30, mag_min: float = 2.5,
               bbox: dict | None = None, sekarang: datetime | None = None) -> pd.DataFrame:
    """Ambil katalog USGS untuk wilayah Indonesia selama `hari` terakhir."""
    sample = _sample_dir()
    if sample is not None:
        df = parse_usgs(json.loads((sample / "usgs.geojson").read_text(encoding="utf-8")))
        return df[df["magnitudo"] >= mag_min].reset_index(drop=True)

    sekarang = sekarang or datetime.now(timezone.utc)
    params = {
        "format": "geojson",
        "starttime": (sekarang - timedelta(days=hari)).strftime("%Y-%m-%dT%H:%M:%S"),
        "minmagnitude": mag_min,
        "orderby": "time",
        "limit": 20000,
        **(bbox or INDONESIA_BBOX),
    }
    return parse_usgs(_get_json(USGS_URL, params=params))

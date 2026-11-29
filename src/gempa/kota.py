"""Kota acuan untuk jarak episenter: ibu kota provinsi dan kota di zona aktif.

Koordinat adalah titik pusat kota (perkiraan, ketelitian sekitar 5 km), cukup untuk
jarak episenter yang sendirinya berketidakpastian beberapa kilometer.
"""
from __future__ import annotations

import numpy as np

from .wilayah import jarak_km

# nama, lintang, bujur, zona waktu
KOTA = [
    ("Banda Aceh", 5.55, 95.32, "WIB"), ("Meulaboh", 4.14, 96.13, "WIB"),
    ("Medan", 3.59, 98.67, "WIB"), ("Gunungsitoli", 1.28, 97.61, "WIB"),
    ("Padang", -0.95, 100.42, "WIB"), ("Pekanbaru", 0.51, 101.45, "WIB"),
    ("Tanjung Pinang", 0.92, 104.46, "WIB"), ("Jambi", -1.61, 103.61, "WIB"),
    ("Bengkulu", -3.80, 102.27, "WIB"), ("Palembang", -2.98, 104.78, "WIB"),
    ("Pangkal Pinang", -2.13, 106.12, "WIB"), ("Bandar Lampung", -5.45, 105.27, "WIB"),
    ("Serang", -6.12, 106.15, "WIB"), ("Jakarta", -6.20, 106.82, "WIB"),
    ("Bandung", -6.92, 107.62, "WIB"), ("Sukabumi", -6.92, 106.93, "WIB"),
    ("Cilacap", -7.73, 109.01, "WIB"), ("Semarang", -6.97, 110.42, "WIB"),
    ("Yogyakarta", -7.80, 110.37, "WIB"), ("Pacitan", -8.19, 111.10, "WIB"),
    ("Surabaya", -7.25, 112.75, "WIB"), ("Malang", -7.98, 112.63, "WIB"),
    ("Banyuwangi", -8.22, 114.37, "WIB"), ("Pontianak", -0.03, 109.34, "WIB"),
    ("Palangka Raya", -2.21, 113.92, "WIB"),
    ("Denpasar", -8.65, 115.22, "WITA"), ("Mataram", -8.58, 116.12, "WITA"),
    ("Bima", -8.47, 118.73, "WITA"), ("Labuan Bajo", -8.50, 119.89, "WITA"),
    ("Ende", -8.84, 121.66, "WITA"), ("Maumere", -8.62, 122.21, "WITA"),
    ("Kupang", -10.18, 123.61, "WITA"), ("Banjarmasin", -3.32, 114.59, "WITA"),
    ("Samarinda", -0.50, 117.15, "WITA"), ("Tanjung Selor", 2.85, 117.37, "WITA"),
    ("Makassar", -5.15, 119.43, "WITA"), ("Mamuju", -2.68, 118.89, "WITA"),
    ("Palu", -0.90, 119.87, "WITA"), ("Luwuk", -0.95, 122.79, "WITA"),
    ("Kendari", -3.97, 122.52, "WITA"), ("Gorontalo", 0.54, 123.06, "WITA"),
    ("Manado", 1.47, 124.84, "WITA"), ("Bitung", 1.44, 125.18, "WITA"),
    ("Ternate", 0.79, 127.38, "WIT"), ("Ambon", -3.70, 128.18, "WIT"),
    ("Tual", -5.64, 132.75, "WIT"), ("Saumlaki", -7.98, 131.30, "WIT"),
    ("Sorong", -0.88, 131.26, "WIT"), ("Manokwari", -0.86, 134.06, "WIT"),
    ("Nabire", -3.37, 135.50, "WIT"), ("Jayapura", -2.53, 140.72, "WIT"),
    ("Wamena", -4.10, 138.95, "WIT"), ("Merauke", -8.49, 140.40, "WIT"),
]

_LAT = np.array([k[1] for k in KOTA])
_LON = np.array([k[2] for k in KOTA])


def kota_terdekat(lat: float, lon: float, n: int = 3) -> list[tuple[str, float]]:
    """n kota terdekat dari satu titik, beserta jaraknya (km)."""
    d = jarak_km(lat, lon, _LAT, _LON)
    urut = np.argsort(d)[:n]
    return [(KOTA[i][0], float(d[i])) for i in urut]

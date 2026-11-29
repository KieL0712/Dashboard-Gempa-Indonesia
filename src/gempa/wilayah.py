"""Atribusi wilayah untuk episenter: provinsi, kelompok pulau, zona waktu, dan kota terdekat.

Batas provinsi memakai Natural Earth 1:10m (33 provinsi, sebelum pemekaran Papua
dan Kalimantan Utara). Episenter di laut diberi provinsi terdekat beserta jaraknya
ke daratan provinsi itu.
"""
from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
from shapely import STRtree, points
from shapely.geometry import shape
from shapely.ops import nearest_points

DATA = Path(__file__).resolve().parents[2] / "data"
R_BUMI = 6371.0
BATAS_LUAR_KM = 250  # lebih jauh dari ini dari provinsi mana pun: di luar Indonesia

PULAU = {
    "Aceh": "Sumatera", "Sumatera Utara": "Sumatera", "Sumatera Barat": "Sumatera",
    "Riau": "Sumatera", "Kepulauan Riau": "Sumatera", "Jambi": "Sumatera",
    "Sumatera Selatan": "Sumatera", "Bangka-Belitung": "Sumatera", "Bengkulu": "Sumatera",
    "Lampung": "Sumatera",
    "Banten": "Jawa", "Jakarta Raya": "Jawa", "Jawa Barat": "Jawa", "Jawa Tengah": "Jawa",
    "Yogyakarta": "Jawa", "Jawa Timur": "Jawa",
    "Bali": "Bali dan Nusa Tenggara", "Nusa Tenggara Barat": "Bali dan Nusa Tenggara",
    "Nusa Tenggara Timur": "Bali dan Nusa Tenggara",
    "Kalimantan Barat": "Kalimantan", "Kalimantan Tengah": "Kalimantan",
    "Kalimantan Selatan": "Kalimantan", "Kalimantan Timur": "Kalimantan",
    "Sulawesi Utara": "Sulawesi", "Gorontalo": "Sulawesi", "Sulawesi Tengah": "Sulawesi",
    "Sulawesi Barat": "Sulawesi", "Sulawesi Selatan": "Sulawesi", "Sulawesi Tenggara": "Sulawesi",
    "Maluku": "Maluku", "Maluku Utara": "Maluku",
    "Papua": "Papua", "Papua Barat": "Papua",
}
URUTAN_PULAU = ["Sumatera", "Jawa", "Bali dan Nusa Tenggara", "Kalimantan", "Sulawesi",
                "Maluku", "Papua", "Luar Indonesia"]

ZONA = {
    "Sumatera": "WIB", "Jawa": "WIB", "Bali dan Nusa Tenggara": "WITA", "Sulawesi": "WITA",
    "Maluku": "WIT", "Papua": "WIT",
}
ZONA_KALIMANTAN = {"Kalimantan Barat": "WIB", "Kalimantan Tengah": "WIB",
                   "Kalimantan Selatan": "WITA", "Kalimantan Timur": "WITA"}
OFFSET_ZONA = {"WIB": 7, "WITA": 8, "WIT": 9}

NAMA_TAMPIL = {"Jakarta Raya": "DKI Jakarta", "Yogyakarta": "DI Yogyakarta",
               "Bangka-Belitung": "Kepulauan Bangka Belitung"}


def jarak_km(lat1, lon1, lat2, lon2):
    """Jarak lingkaran besar (haversine), bekerja untuk skalar maupun array numpy."""
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dl = np.radians(np.asarray(lon2) - np.asarray(lon1))
    h = np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * R_BUMI * np.arcsin(np.sqrt(np.clip(h, 0, 1)))


def zona_provinsi(provinsi: str) -> str:
    if provinsi in ZONA_KALIMANTAN:
        return ZONA_KALIMANTAN[provinsi]
    return ZONA.get(PULAU.get(provinsi, ""), "WIB")


@dataclass(frozen=True)
class Atribusi:
    provinsi: str | None      # None bila di luar Indonesia
    pulau: str
    zona: str
    di_darat: bool
    jarak_darat_km: float     # 0 bila di darat
    negara: str | None = None  # nama negara bila di daratan negara tetangga


@lru_cache(maxsize=1)
def _geometri():
    prov = json.loads((DATA / "provinsi.geojson").read_text(encoding="utf-8"))
    negara = json.loads((DATA / "negara_tetangga.geojson").read_text(encoding="utf-8"))
    gp = [shape(f["geometry"]) for f in prov["features"]]
    np_ = [f["properties"]["nama"] for f in prov["features"]]
    gn = [shape(f["geometry"]) for f in negara["features"]]
    nn = [f["properties"]["nama"] for f in negara["features"]]
    return gp, np_, STRtree(gp), gn, nn, STRtree(gn)


def atribusi(lat: np.ndarray, lon: np.ndarray) -> list[Atribusi]:
    """Atribusi wilayah untuk banyak titik sekaligus."""
    gp, nama, pohon, gn, nama_negara, pohon_negara = _geometri()
    lat = np.asarray(lat, dtype=float)
    lon = np.asarray(lon, dtype=float)
    titik = points(lon, lat)

    idx_titik, idx_prov = pohon.query(titik, predicate="intersects")
    darat = dict(zip(idx_titik.tolist(), idx_prov.tolist()))
    idx_t2, idx_neg = pohon_negara.query(titik, predicate="intersects")
    di_negara = dict(zip(idx_t2.tolist(), idx_neg.tolist()))
    terdekat = pohon.nearest(titik)

    hasil = []
    for i, p in enumerate(titik):
        if i in darat:
            prov = nama[darat[i]]
            hasil.append(Atribusi(prov, PULAU[prov], zona_provinsi(prov), True, 0.0))
            continue
        if i in di_negara:
            hasil.append(Atribusi(None, "Luar Indonesia", "WIB", True, 0.0,
                                  negara=nama_negara[di_negara[i]]))
            continue
        j = int(terdekat[i])
        q = nearest_points(p, gp[j])[1]
        d = float(jarak_km(lat[i], lon[i], q.y, q.x))
        prov = nama[j]
        if d > BATAS_LUAR_KM:
            hasil.append(Atribusi(None, "Luar Indonesia", zona_provinsi(prov), False, d))
        else:
            hasil.append(Atribusi(prov, PULAU[prov], zona_provinsi(prov), False, d))
    return hasil


def nama_tampil(provinsi: str | None) -> str | None:
    return NAMA_TAMPIL.get(provinsi, provinsi) if provinsi else None


# ------------------------------------------------------------------ teks lokasi USGS
ARAH = {"N": "utara", "S": "selatan", "E": "timur", "W": "barat",
        "NE": "timur laut", "NW": "barat laut", "SE": "tenggara", "SW": "barat daya",
        "NNE": "utara-timur laut", "ENE": "timur-timur laut", "ESE": "timur-tenggara",
        "SSE": "selatan-tenggara", "SSW": "selatan-barat daya", "WSW": "barat-barat daya",
        "WNW": "barat-barat laut", "NNW": "utara-barat laut"}
WILAYAH_LAUT = {
    "Banda Sea": "Laut Banda", "Molucca Sea": "Laut Maluku", "Ceram Sea": "Laut Seram",
    "Flores Sea": "Laut Flores", "Celebes Sea": "Laut Sulawesi", "Java Sea": "Laut Jawa",
    "Savu Sea": "Laut Sawu", "Timor Sea": "Laut Timor", "Arafura Sea": "Laut Arafura",
    "Halmahera Sea": "Laut Halmahera", "Bismarck Sea": "Laut Bismarck",
    "South China Sea": "Laut Cina Selatan", "Philippine Sea": "Laut Filipina",
    "Kepulauan Talaud": "Kepulauan Talaud", "Kepulauan Sangihe": "Kepulauan Sangihe",
    "Kepulauan Barat Daya": "Kepulauan Barat Daya", "Kepulauan Babar": "Kepulauan Babar",
    "Kepulauan Tanimbar": "Kepulauan Tanimbar", "Kepulauan Kai": "Kepulauan Kai",
    "Kepulauan Aru": "Kepulauan Aru", "Kepulauan Mentawai": "Kepulauan Mentawai",
}
POLA_JARAK = re.compile(r"^(\d+(?:\.\d+)?) km ([NSEW]{1,3}) of (.+)$")


def terjemah_tempat(teks: str | None) -> str:
    """'125 km SW of Bengkulu, Indonesia' -> '125 km barat daya Bengkulu'."""
    if not isinstance(teks, str) or not teks.strip():
        return "Lokasi tidak tercatat"
    t = teks.strip()
    t = re.sub(r",? Indonesia$", "", t)
    t = re.sub(r" [Rr]egion$", "", t)
    m = POLA_JARAK.match(t)
    if m:
        jarak, arah, tempat = m.groups()
        return f"{jarak} km {ARAH.get(arah, arah)} {tempat}"
    t = re.sub(r"\b([Nn]orthern|[Ss]outhern|[Cc]entral) ([A-Z][\w ]*)",
               lambda m: f"{m.group(2)} bagian " + {"n": "utara", "s": "selatan", "c": "tengah"}[m.group(1)[0].lower()], t)
    pulau = re.match(r"^([A-Z][\w ]*?) Islands?(.*)$", t)
    if pulau:
        t = f"Kepulauan {pulau.group(1)}{pulau.group(2)}"
    for en, idn in WILAYAH_LAUT.items():
        if t == en or t.startswith(en + " "):
            t = idn + t[len(en):]
            break
    for en, idn in (("Papua New Guinea", "Papua Nugini"), ("Java", "Jawa"), ("Celebes", "Sulawesi"),
                    ("Moluccas", "Maluku"), ("Philippines", "Filipina"), ("East Timor", "Timor Leste")):
        t = re.sub(rf"\b{en}\b", idn, t)
    pengganti = [("off the west coast of ", "lepas pantai barat "),
                 ("off the south coast of ", "lepas pantai selatan "),
                 ("near the north coast of ", "dekat pantai utara "),
                 ("near the south coast of ", "dekat pantai selatan "),
                 ("near the coast of ", "dekat pantai "),
                 ("southwest of ", "sebelah barat daya "), ("northwest of ", "sebelah barat laut "),
                 ("southeast of ", "sebelah tenggara "), ("northeast of ", "sebelah timur laut "),
                 ("south of ", "sebelah selatan "), ("north of ", "sebelah utara "),
                 ("west of ", "sebelah barat "), ("east of ", "sebelah timur ")]
    for en, idn in pengganti:
        t = t.replace(en, idn)
    return t[:1].upper() + t[1:]

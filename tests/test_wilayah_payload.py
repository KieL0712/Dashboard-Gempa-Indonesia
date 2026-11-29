import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from gempa import analysis as an
from gempa import kota, payload
from gempa import sources as src
from gempa import wilayah as wl

FIX = Path(__file__).parent / "fixtures"


# ------------------------------------------------------------------ atribusi wilayah
@pytest.mark.parametrize("lat, lon, prov, pulau, zona, darat", [
    (-6.20, 106.82, "Jakarta Raya", "Jawa", "WIB", True),       # Jakarta
    (-7.98, 112.63, "Jawa Timur", "Jawa", "WIB", True),         # Malang
    (-8.65, 115.22, "Bali", "Bali dan Nusa Tenggara", "WITA", True),
    (-3.32, 114.59, "Kalimantan Selatan", "Kalimantan", "WITA", True),
    (-2.53, 140.72, "Papua", "Papua", "WIT", True),             # Jayapura
    (0.10, 124.09, "Sulawesi Utara", "Sulawesi", "WITA", False),  # laut, gempa BMKG 29 Nov 2026
])
def test_atribusi_titik_dikenal(lat, lon, prov, pulau, zona, darat):
    a = wl.atribusi(np.array([lat]), np.array([lon]))[0]
    assert (a.provinsi, a.pulau, a.zona, a.di_darat) == (prov, pulau, zona, darat)
    if not darat:
        assert 0 < a.jarak_darat_km < wl.BATAS_LUAR_KM


def test_atribusi_negara_tetangga_dan_laut_lepas():
    a = wl.atribusi(np.array([-3.0, 7.0, -2.0]), np.array([142.0, 126.0, 96.0]))
    assert a[0].pulau == "Luar Indonesia" and a[0].negara == "Papua New Guinea"
    assert a[1].pulau == "Luar Indonesia" and a[1].negara == "Philippines"
    assert a[2].pulau == "Luar Indonesia" and a[2].negara is None
    assert a[2].jarak_darat_km > wl.BATAS_LUAR_KM


def test_semua_provinsi_punya_kelompok_dan_zona():
    data = json.loads((wl.DATA / "provinsi.geojson").read_text(encoding="utf-8"))
    for f in data["features"]:
        nama = f["properties"]["nama"]
        assert nama in wl.PULAU
        assert wl.zona_provinsi(nama) in wl.OFFSET_ZONA


def test_jarak_km_haversine():
    # Jakarta ke Surabaya sekitar 660 km
    assert wl.jarak_km(-6.20, 106.82, -7.25, 112.75) == pytest.approx(663, abs=10)


@pytest.mark.parametrize("asli, hasil", [
    ("125 km SW of Bengkulu, Indonesia", "125 km barat daya Bengkulu"),
    ("34 km NNE of Tobelo, Indonesia", "34 km utara-timur laut Tobelo"),
    ("Banda Sea", "Laut Banda"),
    ("Celebes Sea", "Laut Sulawesi"),
    ("Northern Molucca Sea", "Laut Maluku bagian utara"),
    ("Kepulauan Talaud, Indonesia", "Kepulauan Talaud"),
    ("Mentawai Islands region, Indonesia", "Kepulauan Mentawai"),
    ("south of Java, Indonesia", "Sebelah selatan Jawa"),
    ("off the west coast of northern Sumatra", "Lepas pantai barat Sumatra bagian utara"),
    ("Mindanao, Philippines", "Mindanao, Filipina"),
    ("Papua New Guinea", "Papua Nugini"),
    (None, "Lokasi tidak tercatat"),
    (float("nan"), "Lokasi tidak tercatat"),
])
def test_terjemah_tempat(asli, hasil):
    assert wl.terjemah_tempat(asli) == hasil


def test_kota_terdekat():
    hasil = kota.kota_terdekat(-7.95, 112.60, n=2)
    assert hasil[0][0] == "Malang" and hasil[0][1] < 10
    assert hasil[1][1] >= hasil[0][1]


# ------------------------------------------------------------------ energi dan susulan
def test_energi_naik_32_kali_per_magnitudo():
    assert an.energi_joule(6.0) / an.energi_joule(5.0) == pytest.approx(10 ** 1.5)


def test_jendela_gardner_knopoff():
    km, hari = an.jendela_susulan(6.0)
    assert km == pytest.approx(10 ** (0.1238 * 6 + 0.983))
    assert hari == pytest.approx(10 ** (0.5409 * 6 - 0.547))
    _, hari_besar = an.jendela_susulan(7.0)
    assert hari_besar == pytest.approx(10 ** (0.032 * 7 + 2.7389))


def test_gempa_susulan():
    t0 = pd.Timestamp("2026-11-01", tz="UTC")
    df = pd.DataFrame({
        "waktu_utc": [t0, t0 + pd.Timedelta(hours=5), t0 + pd.Timedelta(days=2),
                      t0 - pd.Timedelta(days=1), t0 + pd.Timedelta(days=1), t0 + pd.Timedelta(days=600)],
        "lat": [-7.0, -7.1, -7.2, -7.0, -2.0, -7.0],
        "lon": [110.0, 110.1, 110.0, 110.0, 120.0, 110.0],
        "magnitudo": [6.0, 4.5, 4.0, 4.0, 4.0, 4.0],
    })
    hasil = an.gempa_susulan(df, 0)
    # hanya baris 1 dan 2: baris 3 sebelum gempa utama, 4 terlalu jauh, 5 di luar jendela waktu (M 6: sekitar 500 hari)
    assert list(hasil.index) == [1, 2]


# ------------------------------------------------------------------ payload
def test_payload_lengkap():
    katalog = src.parse_usgs(json.loads((FIX / "usgs_sample.geojson").read_text(encoding="utf-8")))
    bmkg = {"terbaru": src.parse_bmkg(json.loads((FIX / "bmkg_autogempa.json").read_text(encoding="utf-8"))),
            "terkini": src.parse_bmkg(json.loads((FIX / "bmkg_gempaterkini.json").read_text(encoding="utf-8"))),
            "dirasakan": None}
    p = payload.susun(katalog, bmkg, {}, 30, 2.5)
    assert p["katalog"]["kolom"] == payload.KOLOM_KATALOG
    assert len(p["katalog"]["baris"]) == len(katalog)
    assert all(len(b) == len(payload.KOLOM_KATALOG) for b in p["katalog"]["baris"])
    assert len(p["bmkg"]["terkini"]) == 15 and p["bmkg"]["dirasakan"] == []
    assert {"daratan", "provinsi", "lempeng"} <= set(p["peta"])
    assert len(p["kota"]) == len(kota.KOTA)
    json.dumps(p)  # harus bisa diserialisasi untuk dikirim ke peramban


def test_payload_katalog_kosong():
    p = payload.susun(None, {"terbaru": None, "terkini": None, "dirasakan": None},
                      {"usgs": "timeout"}, 30, 2.5)
    assert p["katalog"]["baris"] == [] and p["galat"]["usgs"] == "timeout"

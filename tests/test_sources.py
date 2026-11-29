import json
from pathlib import Path

import pandas as pd

from gempa import sources as src

FIX = Path(__file__).parent / "fixtures"


def muat(nama):
    return json.loads((FIX / nama).read_text(encoding="utf-8"))


def test_parse_bmkg_list():
    df = src.parse_bmkg(muat("bmkg_gempaterkini.json"))
    assert len(df) == 15
    assert list(df.columns) == src.KOLOM_BMKG
    assert df["waktu_utc"].dt.tz is not None
    assert df["waktu_utc"].is_monotonic_decreasing
    # Lintang selatan bernilai negatif
    assert df.loc[0, "lat"] < 0
    assert df["magnitudo"].between(5.0, 10).all()
    assert df["kedalaman_km"].notna().all()


def test_parse_bmkg_objek_tunggal_dan_shakemap():
    df = src.parse_bmkg(muat("bmkg_autogempa.json"))
    assert len(df) == 1
    assert df.loc[0, "shakemap_url"].startswith(src.BMKG_BASE)
    assert df.loc[0, "shakemap_url"].endswith(".mmi.jpg")


def test_parse_bmkg_kosong():
    df = src.parse_bmkg({"Infogempa": {"gempa": []}})
    assert df.empty and list(df.columns) == src.KOLOM_BMKG


def test_angka():
    assert src._angka("10 km") == 10.0
    assert src._angka("5,6") == 5.6
    assert pd.isna(src._angka(None))
    assert pd.isna(src._angka("tidak ada"))


def test_parse_usgs():
    payload = muat("usgs_sample.geojson")
    df = src.parse_usgs(payload)
    jumlah_gempa = sum(
        1 for f in payload["features"]
        if f["properties"].get("type") == "earthquake" and f["properties"].get("mag") is not None
    )
    assert len(df) == jumlah_gempa
    assert list(df.columns) == src.KOLOM_USGS
    assert df["lat"].between(-90, 90).all() and df["lon"].between(-180, 180).all()
    assert df["waktu_utc"].dt.year.eq(2022).all()


def test_fetch_usgs_memakai_parameter_bbox(monkeypatch):
    tercatat = {}

    def palsu(url, params=None):
        tercatat.update(url=url, params=params)
        return {"features": []}

    monkeypatch.setattr(src, "_get_json", palsu)
    df = src.fetch_usgs(hari=7, mag_min=4.0)
    assert df.empty
    assert tercatat["url"] == src.USGS_URL
    assert tercatat["params"]["minmagnitude"] == 4.0
    assert tercatat["params"]["minlatitude"] == src.INDONESIA_BBOX["minlatitude"]


def test_mode_sampel(monkeypatch, tmp_path):
    (tmp_path / "gempaterkini.json").write_text(
        (FIX / "bmkg_gempaterkini.json").read_text(encoding="utf-8"), encoding="utf-8")
    monkeypatch.setenv(src.SAMPLE_DIR_ENV, str(tmp_path))
    assert len(src.fetch_bmkg("terkini")) == 15

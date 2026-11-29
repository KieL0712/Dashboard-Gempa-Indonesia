"""Dashboard Gempa Bumi Indonesia (real-time).

Python mengambil data BMKG dan USGS, memperkaya katalog (provinsi, zona waktu, kota
terdekat), lalu mengirimkannya ke antarmuka web interaktif di folder `frontend/`.

Jalankan: streamlit run app.py
"""
import os
import sys
from pathlib import Path

import streamlit as st

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "src"))
from gempa import payload  # noqa: E402
from gempa import sources as src  # noqa: E402

TTL_DETIK = 300          # data di-cache dan diperbarui otomatis tiap 5 menit
HARI = 365               # katalog USGS setahun; periode lebih pendek difilter di peramban
MAG_MIN = 2.5

st.set_page_config(page_title="Gempa Bumi Indonesia", layout="wide",
                   initial_sidebar_state="collapsed")

# Antarmuka memenuhi layar: sembunyikan header bawaan Streamlit dan hapus jarak tepi.
st.html("""<style>
header[data-testid="stHeader"], [data-testid="stToolbar"], [data-testid="stDecoration"],
[data-testid="stStatusWidget"], footer { display: none !important; }
[data-testid="stMainBlockContainer"], .block-container { padding: 0 !important; max-width: 100% !important; }
[data-testid="stMain"] { overflow: hidden; }
[data-testid="stVerticalBlock"] { gap: 0 !important; }
[data-testid="stElementContainer"] { margin: 0 !important; }
[data-stale="true"], .stale-element { opacity: 1 !important; transition: none !important; }
@media (max-width: 900px) { [data-testid="stMain"] { overflow: auto; } }
</style>""")


@st.cache_data(ttl=TTL_DETIK, show_spinner=False)
def ambil_data() -> dict:
    galat = {}
    try:
        katalog = src.fetch_usgs(hari=HARI, mag_min=MAG_MIN)
    except Exception as e:  # jaringan, timeout, atau format berubah
        katalog, galat["usgs"] = None, f"{type(e).__name__}: {e}"
    bmkg = {}
    for feed in src.BMKG_FEEDS:
        try:
            bmkg[feed] = src.fetch_bmkg(feed)
        except Exception as e:
            bmkg[feed] = None
            galat.setdefault("bmkg", f"feed {src.BMKG_FEEDS[feed]}: {type(e).__name__}: {e}")
    data = payload.susun(katalog, bmkg, galat, HARI, MAG_MIN)
    data["contoh"] = bool(os.environ.get(src.SAMPLE_DIR_ENV))
    return data


@st.cache_resource
def komponen():
    fe = ROOT / "frontend"
    baca = lambda p: (fe / p).read_text(encoding="utf-8")  # noqa: E731
    js = "\n;\n".join([baca("vendor/leaflet.js"), baca("vendor/leaflet-heat.js"),
                        baca("lib.js"), baca("app.js")])
    css = baca("vendor/leaflet.css") + "\n" + baca("style.css")
    return st.components.v2.component("gempa_indonesia", html=baca("index.html"), css=css, js=js)


def muat_ulang():
    ambil_data.clear()


@st.fragment(run_every=TTL_DETIK)
def dashboard():
    with st.spinner("Mengambil data gempa dari BMKG dan USGS"):
        data = ambil_data()
    komponen()(data=data, key="gempa", on_muat_ulang_change=muat_ulang)


dashboard()

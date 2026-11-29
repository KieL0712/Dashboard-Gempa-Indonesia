import numpy as np
import pandas as pd
import pytest

from gempa import analysis as an


def katalog_gr(b=1.0, mc=4.0, n=20000, dm=0.1, seed=0):
    """Katalog sintetis yang mengikuti Gutenberg-Richter, didiskretkan ke 0,1."""
    rng = np.random.default_rng(seed)
    beta = b * np.log(10)
    kontinu = (mc - dm / 2) + rng.exponential(1 / beta, n)
    return np.round(kontinu / dm) * dm


def test_kelas_kedalaman_batas():
    kelas = an.kelas_kedalaman(pd.Series([10, 59.9, 60, 300, 650]))
    assert list(kelas) == [an.LABEL_KEDALAMAN[0], an.LABEL_KEDALAMAN[0],
                           an.LABEL_KEDALAMAN[1], an.LABEL_KEDALAMAN[2],
                           an.LABEL_KEDALAMAN[2]]


def test_jumlah_harian_mengisi_hari_kosong():
    waktu = pd.to_datetime(["2026-11-01 01:00", "2026-11-01 05:00", "2026-11-04 03:00"], utc=True)
    out = an.jumlah_harian(pd.DataFrame({"waktu_utc": waktu}))
    assert list(out["jumlah"]) == [2, 0, 0, 1]
    assert out["jumlah"].sum() == 3


def test_jumlah_harian_memakai_wib():
    # 20:00 UTC = 03:00 WIB keesokan harinya
    out = an.jumlah_harian(pd.DataFrame({"waktu_utc": pd.to_datetime(["2026-11-01 20:00"], utc=True)}))
    assert out.loc[0, "tanggal"] == pd.Timestamp("2026-11-02")


def test_distribusi_kumulatif():
    fmd = an.distribusi_magnitudo(np.array([4.0, 4.0, 4.1, 4.3]))
    assert list(np.round(fmd["magnitudo"], 1)) == [4.0, 4.1, 4.2, 4.3]
    assert list(fmd["jumlah"]) == [2, 1, 0, 1]
    assert list(fmd["kumulatif"]) == [4, 2, 1, 1]


@pytest.mark.parametrize("b_benar", [0.8, 1.0, 1.3])
def test_nilai_b_memulihkan_parameter(b_benar):
    mags = katalog_gr(b=b_benar, mc=4.0)
    hasil = an.nilai_b(mags, mc=4.0)
    assert hasil is not None
    assert abs(hasil.b - b_benar) < 3 * hasil.sigma_b + 0.02
    assert hasil.n == len(mags)


def test_mc_kurvatur_maks_pada_katalog_tidak_lengkap():
    rng = np.random.default_rng(1)
    lengkap = katalog_gr(b=1.0, mc=3.0, n=50000, seed=2)
    # Probabilitas terdeteksi naik dari 0 ke 1 di sekitar M 4,0
    p_deteksi = 1 / (1 + np.exp(-(lengkap - 4.0) / 0.15))
    teramati = lengkap[rng.random(lengkap.size) < p_deteksi]
    mc = an.mc_kurvatur_maks(teramati)
    assert 4.0 <= mc <= 4.5


def test_nilai_b_none_bila_data_sedikit():
    assert an.nilai_b(np.array([4.5, 4.6, 5.0]), mc=4.5) is None

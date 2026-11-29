"""Uji bagian JavaScript dengan Node: sintaks modul komponen, dan kesetaraan fungsi
analisis di frontend/lib.js dengan versi Python di src/gempa/analysis.py."""
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from gempa import analysis as an

ROOT = Path(__file__).resolve().parents[1]
FE = ROOT / "frontend"
NODE = shutil.which("node")
butuh_node = pytest.mark.skipif(NODE is None, reason="Node.js tidak terpasang")


def jalankan_lib(kode: str) -> dict:
    skrip = (FE / "lib.js").read_text(encoding="utf-8") + "\n" + kode
    hasil = subprocess.run([NODE, "-e", skrip], capture_output=True, text=True, check=True)
    return json.loads(hasil.stdout)


@butuh_node
def test_modul_komponen_valid(tmp_path):
    bagian = ["vendor/leaflet.js", "vendor/leaflet-heat.js", "lib.js", "app.js"]
    modul = tmp_path / "komponen.mjs"
    modul.write_text("\n;\n".join((FE / b).read_text(encoding="utf-8") for b in bagian), encoding="utf-8")
    subprocess.run([NODE, "--check", str(modul)], check=True, capture_output=True)


@butuh_node
@pytest.mark.parametrize("seed", [0, 1, 2])
def test_b_value_dan_mc_sama_dengan_python(seed):
    rng = np.random.default_rng(seed)
    kontinu = 2.95 + rng.exponential(1 / np.log(10), 3000)
    p_deteksi = 1 / (1 + np.exp(-(kontinu - 3.8) / 0.15))
    mags = np.round(kontinu[rng.random(kontinu.size) < p_deteksi], 1)

    js = jalankan_lib(f"""
      const m = {json.dumps(mags.tolist())};
      const mc = GL.mcMaxc(m);
      const b = GL.nilaiB(m, mc);
      const f = GL.distribusi(m);
      console.log(JSON.stringify({{mc, b, kum: f.map(x => x.kum), n: f.map(x => x.n)}}));
    """)
    mc = an.mc_kurvatur_maks(mags)
    hb = an.nilai_b(mags, mc)
    fmd = an.distribusi_magnitudo(mags)
    assert js["mc"] == pytest.approx(mc)
    assert js["b"]["b"] == pytest.approx(hb.b, rel=1e-9)
    assert js["b"]["sigma"] == pytest.approx(hb.sigma_b, rel=1e-9)
    assert js["b"]["n"] == hb.n
    assert js["kum"] == fmd["kumulatif"].tolist()
    assert js["n"] == fmd["jumlah"].tolist()


@butuh_node
def test_jendela_susulan_dan_energi_sama_dengan_python():
    js = jalankan_lib("""
      console.log(JSON.stringify([5.0, 6.4, 6.5, 7.2].map(m => [GL.jendelaSusulan(m), GL.energiJoule(m)])));
    """)
    for (w, e), m in zip(js, [5.0, 6.4, 6.5, 7.2]):
        km, hari = an.jendela_susulan(m)
        assert w["km"] == pytest.approx(km) and w["hari"] == pytest.approx(hari)
        assert e == pytest.approx(float(an.energi_joule(m)))

/* Fungsi analisis murni (tanpa DOM). Padanan src/gempa/analysis.py; kesetaraannya diuji
   di tests/test_frontend_lib.py dengan Node. */
const GL = (() => {
  const R_BUMI = 6371;
  const TON_TNT = 4.184e9;
  const rad = (x) => (x * Math.PI) / 180;

  function jarak(lat1, lon1, lat2, lon2) {
    const p1 = rad(lat1), p2 = rad(lat2), dl = rad(lon2 - lon1);
    const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R_BUMI * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
  }

  const kelasKedalaman = (d) => (d < 60 ? 0 : d < 300 ? 1 : 2);
  const energiJoule = (m) => 10 ** (1.5 * m + 4.8);

  function jendelaSusulan(m) {
    const km = 10 ** (0.1238 * m + 0.983);
    const hari = m >= 6.5 ? 10 ** (0.032 * m + 2.7389) : 10 ** (0.5409 * m - 0.547);
    return { km, hari };
  }

  /** Gempa dalam jendela Gardner-Knopoff setelah `utama` yang magnitudonya lebih kecil. */
  function susulan(daftar, utama) {
    const { km, hari } = jendelaSusulan(utama.m);
    const batas = utama.t + hari * 864e5;
    return daftar.filter((e) => e.t > utama.t && e.t <= batas && e.m < utama.m &&
      jarak(utama.lat, utama.lon, e.lat, e.lon) <= km);
  }

  function bulatkan(x, dm) {
    return Math.round(Math.floor(x / dm + 0.5) * dm * 1e6) / 1e6;
  }

  /** Frekuensi magnitudo per bin dm: non-kumulatif dan kumulatif N(>=M). */
  function distribusi(mags, dm = 0.1) {
    const m = mags.filter((x) => Number.isFinite(x)).map((x) => bulatkan(x, dm));
    if (!m.length) return [];
    const lo = Math.min(...m), hi = Math.max(...m);
    const n = Math.round((hi - lo) / dm) + 1;
    const jumlah = new Array(n).fill(0);
    for (const x of m) jumlah[Math.round((x - lo) / dm)] += 1;
    const out = [];
    let kum = 0;
    for (let i = n - 1; i >= 0; i--) { kum += jumlah[i]; out[i] = { m: bulatkan(lo + i * dm, dm), n: jumlah[i], kum }; }
    return out;
  }

  /** Mc dengan kurvatur maksimum + koreksi 0.2 (Wiemer & Wyss 2000; Woessner & Wiemer 2005). */
  function mcMaxc(mags, dm = 0.1, koreksi = 0.2) {
    const f = distribusi(mags, dm);
    if (!f.length) return NaN;
    let best = f[0];
    for (const b of f) if (b.n > best.n) best = b;
    return bulatkan(best.m + koreksi, dm);
  }

  /** b-value maximum likelihood Aki-Utsu, galat baku Shi & Bolt (1982). */
  function nilaiB(mags, mc, dm = 0.1, nMin = 50) {
    const m = mags.filter((x) => x >= mc - 1e-9);
    const n = m.length;
    if (n < nMin) return null;
    const rata = m.reduce((a, b) => a + b, 0) / n;
    const b = Math.LOG10E / (rata - (mc - dm / 2));
    const ss = m.reduce((a, x) => a + (x - rata) ** 2, 0);
    const sigma = 2.3 * b * b * Math.sqrt(ss / (n * (n - 1)));
    const a = Math.log10(n) + b * mc;
    return { b, sigma, a, mc, n };
  }

  function angka(x, desimal = 0) {
    return x.toLocaleString("id-ID", { minimumFractionDigits: desimal, maximumFractionDigits: desimal });
  }

  /** Energi dalam ton TNT, dibulatkan ke satuan yang mudah dibaca. */
  function teksTNT(joule) {
    const ton = joule / TON_TNT;
    if (ton >= 1e6) return `${angka(ton / 1e6, 1)} juta ton TNT`;
    if (ton >= 1e3) return `${angka(ton / 1e3, 1)} ribu ton TNT`;
    if (ton >= 1) return `${angka(ton, 0)} ton TNT`;
    return `${angka(ton * 1000, 0)} kg TNT`;
  }

  return { jarak, kelasKedalaman, energiJoule, jendelaSusulan, susulan, distribusi, mcMaxc,
    nilaiB, angka, teksTNT, TON_TNT };
})();

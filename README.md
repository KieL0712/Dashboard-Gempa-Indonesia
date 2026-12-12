# Dashboard Gempa Bumi Indonesia (Real-time)

## Apa arti kenaikan satu magnitudo?

Dasbor menggabungkan catatan BMKG dan USGS. Saya membandingkan perubahan estimasi energi dan radius pencarian kejadian di sekitar episenter saat magnitudo meningkat.

![Kepekaan terhadap magnitudo](insights/figure.svg)

[Studi interaktif](https://kiel0712.github.io/gempa.html?lang=id) · [Tabel hasil](insights/results.csv) · [Kode Python](insights/report.py)

Saya menjalankan fungsi energi dan jarak pada dasbor dengan langkah 0,1 magnitudo. Grafik menampilkan M 5–9. CSV mencakup M 4–9,2 dan durasi jendela waktu.

Angka ini adalah hasil perhitungan rumus. Jendela pencarian membantu menyaring kejadian, tetapi tidak membuktikan hubungan sebab akibat antargempa. Energi saja tidak mengukur kerusakan setempat.

Jalankan `python insights/report.py` dari akar repositori untuk menghitung ulang tabel hasil. 

![tests](https://github.com/KieL0712/Dashboard-Gempa-Indonesia/actions/workflows/tests.yml/badge.svg)

Peta ini mengambil catatan gempa BMKG dan USGS setiap lima menit. Pilih gempa untuk melihat kedalaman dan perkiraan energinya, atau putar ulang peta untuk mengikuti urutan kejadian di sekitar episenter. Tab penampang memperlihatkan sebaran kedalaman, sedangkan tab Gutenberg–Richter membandingkan magnitudo dan frekuensi gempa.

**Demo:** https://gempa-indonesia.streamlit.app

![Tampilan dashboard](docs/screenshot.png)

<!-- detail -->
### Seberapa luas area pencarian?

Radius bertambah dari 40,0 km pada M 5 menjadi 70,7 km pada M 7. Karena luas bertambah mengikuti kuadrat radius, area pencarian menjadi lebih dari tiga kali lipat.

![Luas pencarian relatif ke M 5](insights/detail.svg)

Ukuran lingkaran mengikuti radius pencarian di dasbor. Saya menghitung luas dengan πr² pada pendekatan bidang datar. Lingkaran ini menunjukkan aturan seleksi kejadian dan tidak memetakan potensi kerusakan.

[Data grafik](insights/detail.csv) · [Skrip Python](insights/detail.py) · [Buka visualisasi](https://kiel0712.github.io/gempa.html?lang=id#detail-study)

Jalankan `python insights/detail.py` dari akar repositori untuk menghasilkan kembali tabel ini dari data yang disertakan.

<!-- /detail -->

## Yang bisa dilakukan

**Peta**
- Klik episenter untuk melihat magnitudo, kedalaman, lokasi, provinsi (di darat atau di laut dan jaraknya ke daratan), waktu WIB dan waktu setempat (WITA/WIT), serta kota terdekat.
- Arahkan kursor ke titik untuk ringkasan cepat; titik yang terjadi dalam 24 jam terakhir diberi cincin putih.
- **Sorot gempa susulan**: gempa dalam jendela ruang dan waktu Gardner-Knopoff (1974) setelah gempa terpilih ditampilkan, sisanya diredupkan.
- **Putar ulang**: urutan gempa selama periode terpilih dimainkan di peta, bisa dijeda dan digeser.
- Lapisan: batas lempeng tektonik (PB2002), batas provinsi, peta kepadatan gempa, kota, dan peta detail OpenStreetMap.

**Panel kiri**
- Gempa terbaru BMKG dengan status potensi tsunami, laporan dirasakan (MMI), dan peta guncangan.
- Filter periode (24 jam sampai 1 tahun), magnitudo minimum, kelas kedalaman, kelompok pulau, dan pencarian lokasi. Semua filter langsung memperbarui peta, daftar, ringkasan, dan grafik.
- Daftar gempa dari katalog USGS, 15 gempa M 5+ BMKG, atau 15 gempa dirasakan BMKG. Mengarahkan kursor ke item menyorot titiknya di peta; mengklik item membawa peta ke lokasi itu.

**Tab analisis**
| Tab | Isi |
|---|---|
| Ringkasan | Magnitudo terhadap waktu, jumlah gempa per hari, dan jumlah per wilayah (klik untuk memfilter) |
| Penampang kedalaman | Kedalaman hiposenter terhadap bujur atau lintang; memperlihatkan lempeng yang menunjam |
| Energi | Energi kumulatif (ton TNT) dan gempa penyumbang energi terbesar |
| Gutenberg-Richter | Distribusi magnitudo-frekuensi, magnitudo kelengkapan (Mc), dan b-value |
| Kota terdekat | Gempa dalam radius 100, 250, atau 500 km dari sebuah kota |
| Data | Tabel yang bisa diurutkan, unduh CSV atau GeoJSON |

## Metode

- **Kelas kedalaman** mengikuti BMKG: dangkal < 60 km, menengah 60 sampai 300 km, dalam > 300 km.
- **Energi**: log₁₀ E = 1,5 M + 4,8 (Gutenberg & Richter, 1956), dikonversi ke ton TNT (4,184 × 10⁹ J).
- **Mc** dengan kurvatur maksimum + 0,2 (Wiemer & Wyss, 2000; Woessner & Wiemer, 2005).
- **b-value** dengan maximum likelihood Aki-Utsu (Aki, 1965; Utsu, 1965), galat baku Shi & Bolt (1982); hanya ditampilkan bila ada minimal 50 gempa di atas Mc.
- **Gempa susulan**: jendela Gardner & Knopoff (1974), L = 10^(0,1238M + 0,983) km; T = 10^(0,5409M − 0,547) hari untuk M < 6,5 dan 10^(0,032M + 2,7389) hari untuk M ≥ 6,5.
- **Wilayah**: titik episenter diuji terhadap poligon provinsi; episenter di laut diberi provinsi terdekat dan jaraknya ke daratan.

Analisis dihitung di Python (`src/gempa/analysis.py`) dan diulang di JavaScript (`frontend/lib.js`) agar filter terasa instan. Kedua implementasi diuji memberi hasil yang sama (`tests/test_frontend.py`).

## Arsitektur

```
app.py                    Streamlit: ambil data, cache 5 menit, kirim ke antarmuka
src/gempa/sources.py      Pengambilan dan parsing BMKG dan USGS
src/gempa/wilayah.py      Provinsi, kelompok pulau, zona waktu, terjemahan nama lokasi USGS
src/gempa/kota.py         Kota acuan untuk jarak episenter
src/gempa/analysis.py     Mc, b-value, energi, jendela gempa susulan
src/gempa/payload.py      Menyusun data untuk antarmuka
frontend/                 Antarmuka (komponen Streamlit v2): HTML, CSS, JavaScript, Leaflet
data/                     Peta dasar: daratan, provinsi, negara tetangga, batas lempeng
tests/                    Unit test Python dan uji kesetaraan JavaScript (pytest + Node)
```

## Menjalankan di komputer

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
streamlit run app.py
```

Tes (bagian JavaScript butuh Node.js; tanpa Node, tes itu dilewati):

```bash
pytest -q
```

Untuk pengembangan tanpa internet, arahkan `GEMPA_SAMPLE_DIR` ke folder berisi `autogempa.json`, `gempaterkini.json`, `gempadirasakan.json`, dan `usgs.geojson`. Dashboard lalu menampilkan label "Mode data contoh".

## Sumber data dan lisensi

| Data | Sumber | Catatan |
|---|---|---|
| Gempa terbaru, M 5+, dirasakan | [BMKG](https://data.bmkg.go.id/gempabumi/) | Wajib mencantumkan BMKG sebagai sumber |
| Katalog gempa | [USGS FDSN Event API](https://earthquake.usgs.gov/fdsnws/event/1/) | Domain publik |
| Batas lempeng | PB2002 (Bird, 2003), disusun Hugo Ahlenius, Nordpil, dan Peter Bird via [fraxen/tectonicplates](https://github.com/fraxen/tectonicplates) | ODC-By 1.0 |
| Daratan, provinsi, negara | [Natural Earth](https://www.naturalearthdata.com) | Domain publik; 33 provinsi, sebelum pemekaran Papua dan Kalimantan Utara |
| Peta detail (opsional) | © OpenStreetMap, © CARTO | Dimuat dari internet saat lapisan diaktifkan |

Pustaka: [Leaflet](https://leafletjs.com) (BSD-2), [Leaflet.heat](https://github.com/Leaflet/Leaflet.heat) (BSD-2), huruf IBM Plex (SIL Open Font License). Salinan lisensinya ada di `frontend/vendor/` dan `static/fonts/`.

## Keterbatasan

- Katalog USGS berasal dari jaringan global, sehingga gempa kecil di Indonesia tidak semuanya tercatat. Mc di tab Gutenberg-Richter menunjukkan batas kelengkapannya. Feed publik BMKG hanya berisi 15 kejadian per daftar.
- Lokasi episenter dari BMKG dan USGS untuk gempa yang sama bisa berbeda beberapa kilometer.
- Jendela Gardner-Knopoff adalah aturan praktis, bukan pemisahan gempa susulan yang pasti.
- Dashboard ini bukan sistem peringatan dini. Untuk informasi resmi, rujuk BMKG.

## Referensi

- Aki, K. (1965). Maximum likelihood estimate of b in the formula log N = a − bM and its confidence limits. *Bull. Earthq. Res. Inst.*, 43, 237–239.
- Bird, P. (2003). An updated digital model of plate boundaries. *Geochem. Geophys. Geosyst.*, 4(3), 1027.
- Gardner, J. K., & Knopoff, L. (1974). Is the sequence of earthquakes in Southern California, with aftershocks removed, Poissonian? *BSSA*, 64(5), 1363–1367.
- Gutenberg, B., & Richter, C. F. (1956). Magnitude and energy of earthquakes. *Annali di Geofisica*, 9, 1–15.
- Shi, Y., & Bolt, B. A. (1982). The standard error of the magnitude-frequency b value. *BSSA*, 72(5), 1677–1687.
- Utsu, T. (1965). A method for determining the value of b in a formula log n = a − bM showing the magnitude-frequency relation for earthquakes. *Geophys. Bull. Hokkaido Univ.*, 13, 99–103.
- Wiemer, S., & Wyss, M. (2000). Minimum magnitude of completeness in earthquake catalogs. *BSSA*, 90(4), 859–869.
- Woessner, J., & Wiemer, S. (2005). Assessing the quality of earthquake catalogues. *BSSA*, 95(2), 684–698.

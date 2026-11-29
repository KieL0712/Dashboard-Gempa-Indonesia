# Pemeriksaan desain (antislop Delivery Gate)

Design Read: dashboard pemantauan gempa untuk publik dan perekrut data science, bahasa visual ruang pantau gelap yang mengacu ke USGS Latest Earthquakes dan WRS BMKG (dipilih pemilik dari pratinjau B), dial ENERGY 2 / RHYTHM 1 / MOTION 1.

Diuji 30 Nov 2026 dengan `GEMPA_SAMPLE_DIR` (katalog BMKG 2022 yang digeser waktunya), Chrome headless 1440×900 dan 390×844.

## Blok 1: Hard Gate

| Aturan | Hasil | Bukti |
|---|---|---|
| R-02 em dash | PASS | pencarian karakter em dash (U+2014) di frontend, app.py, src, tests, README: 0 hasil |
| R-03 mobile | PASS | 390 px: `scrollWidth` 390, urutan kartu, peta, filter, daftar, analisis; target sentuh 44 px di media query |
| R-17 angka bersumber | PASS | Semua angka dihitung dari data BMKG/USGS; klaim "lengkap mulai M 4,5" dihapus, diganti Mc hasil hitung |
| R-18 testimoni | PASS | Tidak ada |
| R-23 aset | PASS | Tidak ada logo atau foto; merek berupa teks |
| R-24 navigasi | PASS | Enam tab, semuanya punya panel nyata |
| R-25 kontras | PASS | Teks sekunder #9aa6b2 di #141a20 sekitar 7:1; angka magnitudo di daftar/tabel memakai warna teks + titik warna (warna #a95c2c hanya 3,8:1 untuk teks kecil) |
| R-26 kontrol berfungsi | PASS | 44 klik tercatat di bawah, semua menghasilkan perubahan |
| R-27 state | PASS | Muat: spinner Streamlit + pesan kartu; galat: USGS gagal menampilkan pesan + "Coba lagi" di peta dan daftar; kosong: filter tanpa hasil menampilkan "Kembalikan filter awal" |
| R-28 FAQ | PASS | Tidak ada |
| R-32 keyboard | PASS | Semua kontrol `<button>`/`<input>`/`<select>`; panah kiri/kanan/Home/End di tab; Escape menutup sorotan, putar ulang, pilihan, popup; outline fokus putih 2 px |
| R-33 skrip tambalan | PASS | Tidak ada skrip tambalan di repo; fitur ditulis di `frontend/` |
| R-34 tema | PASS | Hanya satu tema (gelap), tanpa toggle |
| R-35 dijalankan dan diklik | PASS | Daftar klik di bawah, 0 error konsol |
| R-36 klaim palsu | PASS | Tidak ada |
| R-37 arah desain | PASS | Pemilik memilih pratinjau B |
| R-38 konten palsu | PASS | Data contoh diberi label "Mode data contoh (offline), bukan data terkini" |
| R-39 semantik | PASS | `cursor: pointer` di dasar CSS, `not-allowed` saat nonaktif; tombol ikon punya `aria-label`; field punya label; animasi peta dimatikan saat `prefers-reduced-motion`; putar ulang punya tombol Jeda |
| R-40 performa | PASS | Gambar thumbnail dan dialog punya `width`/`height`; tidak ada skrip pihak ketiga di `<head>`; tidak ada angka performa yang dilaporkan |

## Blok 2: Purpose-Gate

| Aturan | Hasil | Alasan |
|---|---|---|
| R-01 warna | PASS | Satu ramp hangat 3 langkah untuk kelas kedalaman (lolos validator ordinal); gradien hanya di lapisan kepadatan untuk intensitas |
| R-04 ikon | PASS | Tidak ada ikon pustaka; titik warna menandai kelas kedalaman |
| R-06 huruf | PASS | IBM Plex Sans untuk UI teknis dengan angka tabular; Plex Mono hanya untuk baris waktu dan koordinat agar rata |
| R-07 latar | PASS | Tanpa grid dekoratif; garis grid hanya di sumbu grafik |
| R-08 panah | PASS | Tidak ada; tautan keluar ditulis "(tab baru)" |
| R-09 lencana | PASS | Satu label status nyata: potensi tsunami BMKG |
| R-10 glass | PASS | Tidak ada blur |
| R-12 bayangan | PASS | Hanya popup peta, karena melayang di atas peta |
| R-13 glow | PASS | Tidak ada |
| R-14 kartu | PASS | Empat angka ringkasan berjenis sama, jadi seragam disengaja |
| R-19 animasi | PASS | Hanya perpindahan peta (orientasi) dan putar ulang yang dimulai pengguna |
| R-22 ilustrasi | PASS | Tidak ada |

## Blok 3: Liveliness

| Pertanyaan | Jawaban |
|---|---|
| Dial dinyatakan | Ya: ENERGY 2 / RHYTHM 1 / MOTION 1 |
| Sesuai dial | Ya: tata letak aplikasi tetap, gerak hanya saat diminta |
| Titik fokus | Peta episenter |
| Ruang kosong struktural | Garis pemisah 1 px membagi panel, bukan kartu bertumpuk |
| Satu aksen | Putih untuk pilihan aktif (cincin, garis tab, tombol tertekan) |
| Motif identitas | Ramp kedalaman yang sama di peta, daftar, grafik, dan pita di sumbu penampang |

## Blok 4: Craftsmanship

C-1 sampai C-5, R-05, R-11, R-15, R-16, R-20, R-21, R-29, R-30, R-31: PASS. Radius 4 px untuk kontrol dan 6 px untuk panel mengambang; label tombol spesifik ("Sorot gempa susulan", "Putar ulang", "Unduh CSV"); tema gelap beralasan (kontras sebaran episenter, dipilih pemilik); palet: netral + satu ramp data + hijau/merah status + putih pilihan.

## Daftar klik (R-35)

Klik item daftar → popup dan kartu terpilih · popup "Detail lengkap" → kartu · "Urut: terbaru/terbesar" berganti · pilih gempa terbesar → "Sorot gempa susulan" → banner + lingkaran jendela · Escape → sorotan berhenti · Escape → kembali ke gempa terbaru · periode 7 hari → 121 gempa · matikan "Dangkal" → 25 · wilayah Sulawesi → 6 · magnitudo 6 → 0, pesan kosong · "Kembalikan filter awal" → 357 · cari "banda" → 41 · reset lewat catatan · lapisan provinsi, kepadatan, kota, lempeng → aktif/nonaktif · "Putar ulang" → label waktu bergerak, tombol "Jeda" · Jeda · Selesai · tab penampang → arah "Selatan ke utara" · tab energi · tab Gutenberg-Richter → "Set magnitudo minimum ke 2,5" → b-value tampil · tab kota → radius 500 km → kota Malang → peta terbang ke lingkaran · tab data → urut kolom M → unduh CSV dan GeoJSON → klik baris → gempa terpilih · panah kanan di tab → tab berikutnya · sumber BMKG M 5+ → filter nonaktif · pilih item BMKG → kartu BMKG · "Kembali ke terbaru" · "Lihat di peta" · sumber Dirasakan · sumber Katalog · zoom · "Seluruh Indonesia" · "Tampilkan 150 lagi" · "Muat ulang" → data dimuat ulang. Error konsol: 0.

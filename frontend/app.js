/* Antarmuka Dashboard Gempa Indonesia (komponen st.components.v2).
   Python mengirim katalog yang sudah diperkaya; semua filter, pilihan, dan grafik
   dihitung di peramban agar interaksi terasa instan. */

const WARNA_K = ["#ffc58a", "#e58a45", "#a95c2c"];
const NAMA_K = ["dangkal", "menengah", "dalam"];
const TZ = { WIB: "Asia/Jakarta", WITA: "Asia/Makassar", WIT: "Asia/Jayapura" };
const PULAU = ["Sumatera", "Jawa", "Bali dan Nusa Tenggara", "Kalimantan", "Sulawesi", "Maluku", "Papua", "Luar Indonesia"];
const AWAL = { periode: 30, mmin: 4.0, kelas: [true, true, true], pulau: "semua", cari: "" };
const BATAS_DAFTAR = 150;
const GERAK = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const d1 = (x) => x.toFixed(1).replace(".", ",");
const m1 = (m) => (m == null ? "?" : d1(m));

function fmtWaktu(t, zona = "WIB", tahun = true) {
  const f = new Intl.DateTimeFormat("id-ID", {
    timeZone: TZ[zona] || TZ.WIB, day: "numeric", month: "short", ...(tahun ? { year: "numeric" } : {}),
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
  return `${f.format(new Date(t))} ${zona}`;
}
function fmtTanggal(t) {
  return new Intl.DateTimeFormat("id-ID", { timeZone: TZ.WIB, day: "numeric", month: "short" }).format(new Date(t));
}
function lalu(t, pendek = false) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return pendek ? "baru" : "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} ${pendek ? "mnt" : "menit lalu"}`;
  if (s < 86400) return `${Math.floor(s / 3600)} ${pendek ? "jam" : "jam lalu"}`;
  return `${Math.floor(s / 86400)} ${pendek ? "hr" : "hari lalu"}`;
}
function koordinat(lat, lon) {
  return `${Math.abs(lat).toFixed(2).replace(".", ",")}° ${lat >= 0 ? "LU" : "LS"} · ${Math.abs(lon).toFixed(2).replace(".", ",")}° ${lon >= 0 ? "BT" : "BB"}`;
}
const ARAH_BMKG = { BaratLaut: "barat laut", BaratDaya: "barat daya", TimurLaut: "timur laut", Tenggara: "tenggara",
  Barat: "barat", Timur: "timur", Utara: "utara", Selatan: "selatan" };
const SINGKATAN = new Set(["NTT", "NTB", "DIY", "DKI"]);
function rapikanToken(x) {
  if (SINGKATAN.has(x)) return x;
  const pisah = x.replace(/BRTDAYA$|BRTDY$/, " BARAT DAYA").replace(/BRT$/, " BARAT")
    .replace(/(.{3,})(TENGGARA|SELATAN|UTARA|TENGAH|TIMUR|BARAT)$/, "$1 $2").replace(/\./g, ". ");
  return pisah.split(" ").filter(Boolean).map((k) => k.charAt(0) + k.slice(1).toLowerCase()).join(" ");
}
function rapikanBMKG(w) {
  const judul = (s) => s.split("-").map(rapikanToken).join(", ");
  const m = /^(\d+) km (\S+) (.+)$/.exec(w || "");
  return m ? `${m[1]} km ${ARAH_BMKG[m[2]] || m[2].toLowerCase()} ${judul(m[3])}` : judul(w || "Lokasi tidak tercatat");
}
function radius(m, zoom) {
  const r = Math.max(2.2, 1.25 * Math.pow(Math.max(m - 2, 0.3), 1.35));
  return r * Math.max(0.8, 1 + 0.18 * (zoom - 5));
}
function niceTicks(lo, hi, n = 5) {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
const lin = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / ((d1 - d0) || 1)) * (r1 - r0);

class GempaApp {
  constructor(root) {
    this.root = root;
    this.$ = (s) => root.querySelector(s);
    this.$$ = (s) => [...root.querySelectorAll(s)];
    this.ui = {};
    this.$$("[data-ui]").forEach((el) => { this.ui[el.dataset.ui] = el; });
    this.state = { ...AWAL, kelas: [...AWAL.kelas], sumber: "katalog", urut: "waktu", tampil: BATAS_DAFTAR,
      pilih: null, sorot: null, tab: "ringkasan", penampang: "bujur", kota: null, radius: 250,
      tblUrut: { k: "t", arah: -1 }, putar: { aktif: false, pos: 1000 },
      lapisan: { lempeng: true, provinsi: false, kepadatan: false, kota: false, detail: false } };
    this.semua = [];
    this.bmkg = { terbaru: [], terkini: [], dirasakan: [] };
    this.diambil = null;
    this.tersaring = [];
    this.siapkanPeta();
    this.pasangKontrol();
    this.renderFilter();
    this.renderPesan("Memuat katalog gempa", "Mengambil data BMKG dan USGS.");
    this.ui.card.innerHTML = `<p class="cardmsg">Memuat gempa terbaru dari BMKG.</p>`;
    this.detik = setInterval(() => this.perbaruiWaktuRelatif(), 60000);
  }

  // ------------------------------------------------------------------ data
  perbarui(data) {
    if (!data) return;
    if (data.diambil === this.diambil) return;
    const pertama = this.diambil === null;
    this.diambil = data.diambil;
    this.data = data;
    const kol = data.katalog.kolom;
    const ix = Object.fromEntries(kol.map((k, i) => [k, i]));
    this.semua = data.katalog.baris.map((r) => {
      const e = {};
      for (const k of kol) e[k] = r[ix[k]];
      e.k = GL.kelasKedalaman(e.d ?? 0);
      e.sumber = "katalog";
      e.cari = `${e.tempat} ${e.prov || ""} ${e.pulau} ${e.negara || ""} ${e.kota}`.toLowerCase();
      return e;
    });
    this.semua.sort((a, b) => b.t - a.t);
    this.byId = new Map(this.semua.map((e) => [e.id, e]));
    for (const key of ["terbaru", "terkini", "dirasakan"]) {
      this.bmkg[key] = (data.bmkg[key] || []).map((e, i) => ({ ...e, id: `bmkg-${key}-${i}`, k: GL.kelasKedalaman(e.d ?? 0), sumber: key }));
    }
    this.kota = data.kota;
    if (pertama) {
      this.gambarPetaDasar(data.peta);
      this.isiKotaDefault();
    }
    if (this.state.pilih && this.state.pilih.sumber === "katalog") {
      this.state.pilih = this.byId.get(this.state.pilih.id) || null;
    }
    this.markers = new Map();
    this.renderStatus();
    this.terapkan();
    this.renderCard();
  }

  isiKotaDefault() {
    const acuan = this.bmkg.terbaru[0] || this.semua[0];
    if (!acuan) { this.state.kota = "Jakarta"; return; }
    let best = null, dmin = Infinity;
    for (const k of this.kota) {
      const d = GL.jarak(acuan.lat, acuan.lon, k.lat, k.lon);
      if (d < dmin) { dmin = d; best = k.nama; }
    }
    this.state.kota = best;
  }

  sekarang() { return Date.now(); }

  lolos(e) {
    const s = this.state;
    if (e.t < this.sekarang() - s.periode * 864e5) return false;
    if (e.m < s.mmin - 1e-9) return false;
    if (!s.kelas[e.k]) return false;
    if (s.pulau !== "semua" && e.pulau !== s.pulau) return false;
    if (s.cari && !e.cari.includes(s.cari)) return false;
    return true;
  }

  sumberAktif() {
    return this.state.sumber === "katalog" ? this.tersaring : this.bmkg[this.state.sumber];
  }

  terapkan() {
    this.tersaring = this.semua.filter((e) => this.lolos(e));
    this.state.tampil = BATAS_DAFTAR;
    this.renderPeta();
    this.renderKpi();
    this.renderDaftar();
    this.renderPanel();
    this.renderResetNote();
    this.renderOpsiPulau();
  }

  // ------------------------------------------------------------------ peta
  siapkanPeta() {
    const L = window.L;
    const map = L.map(this.ui.map, {
      center: [-2.5, 118], zoom: 5, minZoom: 4, maxZoom: 11, zoomControl: false,
      preferCanvas: true, worldCopyJump: false, attributionControl: true,
      maxBounds: [[-25, 75], [20, 160]], keyboard: true,
    });
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution("BMKG · USGS · Natural Earth · PB2002 (Bird 2003)");
    L.control.zoom({ position: "bottomright", zoomInTitle: "Perbesar", zoomOutTitle: "Perkecil" }).addTo(map);
    const Kembali = L.Control.extend({
      options: { position: "bottomright" },
      onAdd: () => {
        const b = L.DomUtil.create("button", "btn ghost");
        b.type = "button"; b.textContent = "Seluruh Indonesia";
        b.setAttribute("aria-label", "Kembalikan tampilan ke seluruh Indonesia");
        L.DomEvent.disableClickPropagation(b);
        b.addEventListener("click", () => map.flyToBounds([[-11, 95], [6, 141]], { duration: 0.6, animate: GERAK() }));
        return b;
      },
    });
    new Kembali().addTo(map);
    map.createPane("dasar").style.zIndex = 200;
    map.createPane("garis").style.zIndex = 300;
    map.createPane("panas").style.zIndex = 350;
    map.createPane("sorot").style.zIndex = 450;
    map.createPane("label").style.zIndex = 460;
    this.renderer = L.canvas({ padding: 0.3 });
    this.rendererDasar = L.canvas({ padding: 0.3, pane: "dasar" });
    this.lyr = {
      gempa: L.layerGroup().addTo(map),
      sorot: L.layerGroup().addTo(map),
      lingkaran: L.layerGroup().addTo(map),
    };
    map.fitBounds([[-11, 95], [6, 141]]);
    map.on("zoomend", () => this.renderPeta(true));
    map.on("click", () => this.ui.map.focus());
    this.map = map;
    new ResizeObserver(() => map.invalidateSize()).observe(this.ui.map);
  }

  gambarPetaDasar(peta) {
    const L = window.L;
    this.lyr.daratan = L.geoJSON(peta.daratan, { pane: "dasar", renderer: this.rendererDasar, interactive: false,
      style: { fillColor: "#212b35", fillOpacity: 1, color: "#34414d", weight: 0.8 } }).addTo(this.map);
    this.lyr.provinsi = L.geoJSON(peta.provinsi, { pane: "garis", interactive: false,
      style: { fill: false, color: "#3a4753", weight: 0.7 } });
    this.lyr.lempeng = L.geoJSON(peta.lempeng, { pane: "garis", interactive: false,
      style: { color: "#9a7556", weight: 1.4, dashArray: "6 4", opacity: 0.9 } });
    this.lyr.detail = L.tileLayer("https://{s}.basemap.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      subdomains: "abcd", maxZoom: 19, attribution: "© OpenStreetMap · © CARTO" });
    this.lyr.kota = L.layerGroup(this.kota.map((k) => L.circleMarker([k.lat, k.lon], {
      pane: "label", radius: 2.5, color: "#9aa6b2", weight: 1, fillColor: "#0e1317", fillOpacity: 1, interactive: false,
    }).bindTooltip(k.nama, { permanent: true, direction: "right", className: "kota", offset: [4, 0] })));
    this.lyr.panas = L.heatLayer([], { pane: "panas", radius: 16, blur: 20, maxZoom: 9, minOpacity: 0.25,
      gradient: { 0.2: "#a95c2c", 0.5: "#e58a45", 0.8: "#ffc58a", 1: "#fff3e0" } });
    this.terapkanLapisan();
  }

  terapkanLapisan() {
    const l = this.state.lapisan;
    for (const nama of ["lempeng", "provinsi", "kota", "detail"]) {
      const lyr = this.lyr[nama];
      if (!lyr) continue;
      if (l[nama] && !this.map.hasLayer(lyr)) lyr.addTo(this.map);
      if (!l[nama] && this.map.hasLayer(lyr)) this.map.removeLayer(lyr);
    }
    if (this.lyr.daratan) {
      this.lyr.daratan.setStyle({ fillOpacity: l.detail ? 0 : 1, opacity: l.detail ? 0 : 1 });
    }
    if (this.lyr.panas) {
      if (l.kepadatan && !this.map.hasLayer(this.lyr.panas)) {
        this.lyr.panas.setLatLngs(this.titikPanas || []);
        this.lyr.panas.addTo(this.map);
      }
      if (!l.kepadatan && this.map.hasLayer(this.lyr.panas)) this.map.removeLayer(this.lyr.panas);
    }
  }

  batasPutar() {
    const s = this.state;
    if (s.sumber !== "katalog" || s.putar.pos >= 1000) return null;
    const t1 = this.sekarang(), t0 = t1 - s.periode * 864e5;
    return t0 + (s.putar.pos / 1000) * (t1 - t0);
  }

  markerUntuk(e) {
    let mk = this.markers.get(e.id);
    if (!mk) {
      mk = window.L.circleMarker([e.lat, e.lon], { renderer: this.renderer, bubblingMouseEvents: false });
      mk.bindTooltip(() => `<b>M ${m1(e.m)}</b> · ${e.d ?? "?"} km · ${lalu(e.t)}<br>${esc(e.tempat || rapikanBMKG(e.wilayah))}`,
        { className: "tt", direction: "top", offset: [0, -4], sticky: false });
      mk.on("click", () => this.pilih(e, { terbang: false }));
      this.markers.set(e.id, mk);
    }
    return mk;
  }

  renderPeta(hanyaRadius = false) {
    if (!this.map) return;
    const z = this.map.getZoom();
    const s = this.state;
    const daftar = this.sumberAktif();
    const batas = this.batasPutar();
    const acuanBaru = batas ?? this.sekarang();
    const susulanId = s.sorot ? new Set(s.sorot.ids) : null;
    if (!hanyaRadius) this.lyr.gempa.clearLayers();
    const urut = [...daftar].sort((a, b) => b.m - a.m);
    const panas = [];
    for (const e of urut) {
      if (batas != null && e.t > batas) {
        if (hanyaRadius) this.lyr.gempa.removeLayer(this.markerUntuk(e));
        continue;
      }
      const mk = this.markerUntuk(e);
      const baru = acuanBaru - e.t <= 864e5 && e.t <= acuanBaru;
      const redup = susulanId && !susulanId.has(e.id) && e.id !== s.sorot.utama;
      mk.setStyle({
        radius: radius(e.m, z), fillColor: WARNA_K[e.k], fillOpacity: redup ? 0.08 : 0.85,
        color: baru ? "#ffffff" : "#0e1317", weight: baru ? 1.6 : 1, opacity: redup ? 0.15 : 1,
      });
      if (!hanyaRadius) this.lyr.gempa.addLayer(mk);
      panas.push([e.lat, e.lon, Math.min(1, 0.25 + 0.12 * (e.m - 2.5))]);
    }
    if (!hanyaRadius) {
      this.titikPanas = panas;
      // leaflet-heat hanya boleh digambar ulang saat sedang terpasang di peta
      if (this.lyr.panas && this.map.hasLayer(this.lyr.panas)) this.lyr.panas.setLatLngs(panas);
    }
    this.renderSorotan();
    this.renderPesanPeta(daftar);
  }

  renderSorotan() {
    const L = window.L;
    this.lyr.sorot.clearLayers();
    const e = this.state.pilih;
    if (!e) return;
    const z = this.map.getZoom();
    L.circleMarker([e.lat, e.lon], { pane: "sorot", radius: radius(e.m, z) + 6, color: "#ffffff", weight: 2,
      fill: false, interactive: false }).addTo(this.lyr.sorot);
  }

  renderPesanPeta(daftar) {
    const g = this.data?.galat || {};
    if (this.state.sumber === "katalog" && g.usgs) {
      this.renderPesan("Katalog USGS tidak dapat diambil",
        `${esc(g.usgs)}. Data BMKG tetap tersedia di daftar BMKG.`, { aksi: "muat-ulang", label: "Coba lagi" });
    } else if (this.state.sumber !== "katalog" && g.bmkg && !daftar.length) {
      this.renderPesan("Data BMKG tidak dapat diambil", `${esc(g.bmkg)}.`, { aksi: "muat-ulang", label: "Coba lagi" });
    } else if (!daftar.length) {
      this.renderPesan("Tidak ada gempa yang cocok dengan filter ini",
        "Perpanjang periode, turunkan magnitudo minimum, atau pilih semua kelas kedalaman.", { aksi: "reset", label: "Kembalikan filter awal" });
    } else {
      this.ui.msg.hidden = true;
    }
  }

  renderPesan(judul, isi, tombol) {
    this.ui.msg.innerHTML = `<div role="alert"><b>${judul}</b>${isi}${tombol ? `<br><button type="button" class="btn" data-act="${tombol.aksi}">${tombol.label}</button>` : ""}</div>`;
    this.ui.msg.hidden = false;
  }

  // ------------------------------------------------------------------ pilihan
  pilih(e, { terbang = true, popup = true } = {}) {
    const s = this.state;
    if (s.sorot && s.sorot.utama !== e.id) s.sorot = null;
    s.pilih = e;
    if (terbang) this.map.flyTo([e.lat, e.lon], Math.max(this.map.getZoom(), 6), { duration: 0.6, animate: GERAK() });
    this.renderPeta(true);
    this.renderCard();
    this.tandaiDaftar();
    if (popup) this.bukaPopup(e);
    if (["ringkasan", "penampang", "energi", "data"].includes(s.tab)) this.renderPanel();
  }

  lepas() {
    this.state.pilih = null;
    this.state.sorot = null;
    this.map.closePopup();
    this.ui.banner.hidden = true;
    this.renderPeta();
    this.renderCard();
    this.tandaiDaftar();
    this.renderPanel();
  }

  infoSusulan(e) {
    if (e.sumber !== "katalog") return null;
    const w = GL.jendelaSusulan(e.m);
    const daftar = GL.susulan(this.semua, e);
    const berjalan = e.t + w.hari * 864e5 > this.sekarang();
    return { ...w, daftar, berjalan };
  }

  bukaPopup(e) {
    const ss = this.infoSusulan(e);
    const wilayah = e.prov ? `${esc(e.prov)}, ${e.darat ? "di darat" : `di laut, ${e.jd} km dari daratan`}`
      : e.negara ? `Daratan ${esc(e.negara)}` : "Di luar wilayah Indonesia";
    const html = `<div class="pp-m">M ${m1(e.m)}<small>${e.d ?? "?"} km, ${NAMA_K[e.k]}</small></div>
      <div class="pp-w">${esc(e.tempat || rapikanBMKG(e.wilayah))}</div>
      <div class="pp-r">${wilayah}<br>${fmtWaktu(e.t)}${e.zona && e.zona !== "WIB" ? ` · ${fmtWaktu(e.t, e.zona, false).split(", ").pop()}` : ""}<br>
      Kota terdekat: <b>${esc(e.kota)}</b>, ${e.jk} km</div>
      <div class="pp-acts"><button type="button" class="btn" data-act="detail">Detail lengkap</button>
      ${ss && ss.daftar.length ? `<button type="button" class="btn" data-act="sorot">Sorot ${ss.daftar.length} susulan</button>` : ""}</div>`;
    window.L.popup({ maxWidth: 300, autoPanPaddingTopLeft: [40, 120], autoPanPaddingBottomRight: [180, 90], className: "pp" })
      .setLatLng([e.lat, e.lon]).setContent(html).openOn(this.map);
  }

  sorotSusulan(e) {
    const ss = this.infoSusulan(e);
    if (!ss) return;
    const s = this.state;
    if (s.sorot && s.sorot.utama === e.id) { this.hentikanSorot(); return; }
    s.sorot = { utama: e.id, ids: ss.daftar.map((x) => x.id) };
    this.map.closePopup();
    // gempa susulan bisa di luar filter aktif: tampilkan semuanya
    const L = window.L;
    this.lyr.lingkaran.clearLayers();
    L.circle([e.lat, e.lon], { radius: ss.km * 1000, color: "#ffffff", weight: 1.2, dashArray: "4 4", fill: false,
      interactive: false, pane: "sorot" }).addTo(this.lyr.lingkaran);
    for (const x of ss.daftar) {
      L.circleMarker([x.lat, x.lon], { pane: "sorot", radius: radius(x.m, this.map.getZoom()), fillColor: WARNA_K[x.k],
        fillOpacity: 0.95, color: "#ffffff", weight: 1, renderer: this.renderer })
        .bindTooltip(`<b>M ${m1(x.m)}</b> · ${fmtWaktu(x.t)}`, { className: "tt" })
        .on("click", () => this.pilih(x, { terbang: false }))
        .addTo(this.lyr.lingkaran);
    }
    this.ui.banner.innerHTML = `<span>Menyorot <b>${ss.daftar.length}</b> gempa susulan M ${m1(e.m)} dalam ${GL.angka(ss.km)} km dan ${GL.angka(ss.hari)} hari${ss.berjalan ? " (jendela masih berjalan)" : ""}</span>
      <button type="button" class="btn" data-act="sorot-henti">Selesai</button>`;
    this.ui.banner.hidden = false;
    this.map.flyToBounds(L.latLng(e.lat, e.lon).toBounds(ss.km * 2600), { duration: 0.6, animate: GERAK() });
    this.renderPeta();
    this.renderCard();
  }

  hentikanSorot() {
    this.state.sorot = null;
    this.lyr.lingkaran.clearLayers();
    this.ui.banner.hidden = true;
    this.renderPeta();
    this.renderCard();
    if (this.state.tab === "kota") this.renderPanel();
  }

  // ------------------------------------------------------------------ kartu
  kotaTerdekat(lat, lon, n = 3) {
    return this.kota.map((k) => ({ ...k, d: GL.jarak(lat, lon, k.lat, k.lon) })).sort((a, b) => a.d - b.d).slice(0, n);
  }

  renderCard() {
    const s = this.state;
    const e = s.pilih;
    const g = this.data?.galat || {};
    if (!e) {
      const b = this.bmkg.terbaru[0];
      if (!b) {
        this.ui.card.innerHTML = g.bmkg
          ? `<div class="kick"><span>Gempa terbaru · BMKG</span></div><p class="cardmsg">Data BMKG tidak dapat diambil (${esc(g.bmkg)}). Katalog USGS di peta tetap diperbarui.</p><button type="button" class="btn" data-act="muat-ulang">Coba lagi</button>`
          : `<p class="cardmsg">Memuat gempa terbaru dari BMKG.</p>`;
        return;
      }
      this.ui.card.innerHTML = this.kartuBMKG(b, "Gempa terbaru · BMKG", false);
      return;
    }
    this.ui.card.innerHTML = e.sumber === "katalog" ? this.kartuKatalog(e) : this.kartuBMKG(e, e.sumber === "terkini" ? "Gempa BMKG M 5+" : "Gempa dirasakan · BMKG", true);
  }

  kartuBMKG(b, judul, bisaTutup) {
    const tsuBahaya = /berpotensi/i.test(b.potensi || "") && !/tidak/i.test(b.potensi || "");
    const kota = b.kota ? `<dt>Kota terdekat</dt><dd>${esc(b.kota)}, ${b.jk} km</dd>` : "";
    const lokal = b.zona && b.zona !== "WIB" ? `<br>${fmtWaktu(b.t, b.zona)}` : "";
    return `<div class="kick"><span>${judul}</span><span data-ui-rel="${b.t}">${bisaTutup ? `<button type="button" class="linkbtn x" data-act="tutup">Kembali ke terbaru</button>` : lalu(b.t)}</span></div>
      <div class="cardgrid"><div>
        <div class="mrow"><div class="bigm" style="color:${WARNA_K[b.k]}"><small>M</small>${m1(b.m)}</div>
          <div class="dep">${b.d ?? "?"} km<span>${NAMA_K[b.k]}</span></div></div>
        <h2>${esc(rapikanBMKG(b.wilayah))}</h2>
      </div>
      ${b.shakemap ? `<button type="button" class="thumb" data-act="shakemap" aria-label="Perbesar peta guncangan BMKG"><img src="${esc(b.shakemap)}" alt="" width="92" height="100" loading="lazy" onerror="this.parentElement.hidden=true"></button>` : ""}
      </div>
      <div class="readout"><b>${fmtWaktu(b.t)}</b>${lokal}<br>${koordinat(b.lat, b.lon)}</div>
      ${b.potensi ? `<span class="pill ${tsuBahaya ? "bad" : "ok"}">${esc(b.potensi)}</span>` : ""}
      <dl class="facts">
        ${b.dirasakan ? `<dt>Dirasakan</dt><dd>${esc(b.dirasakan)} (skala MMI)</dd>` : ""}
        ${b.prov ? `<dt>Provinsi</dt><dd>${esc(b.prov)}${b.darat ? "" : `, laut ${b.jd} km dari daratan`}</dd>` : ""}
        ${kota}
        <dt>Energi</dt><dd>setara ${GL.teksTNT(GL.energiJoule(b.m))}</dd>
      </dl>
      <div class="cardacts"><button type="button" class="btn" data-act="lihat-bmkg" data-id="${b.id}">Lihat di peta</button></div>`;
  }

  kartuKatalog(e) {
    const ss = this.infoSusulan(e);
    const sekitar = this.tersaring.filter((x) => x.id !== e.id && GL.jarak(e.lat, e.lon, x.lat, x.lon) <= 100).length;
    const kota = this.kotaTerdekat(e.lat, e.lon).map((k) => `${esc(k.nama)} ${GL.angka(k.d)} km`).join(", ");
    const wilayah = e.prov ? `${esc(e.prov)}, ${e.darat ? "di darat" : `di laut, ${e.jd} km dari daratan`}`
      : e.negara ? `Daratan ${esc(e.negara)}` : "Di luar wilayah Indonesia";
    const aktif = this.state.sorot && this.state.sorot.utama === e.id;
    const lokal = e.zona && e.zona !== "WIB" ? `<br>${fmtWaktu(e.t, e.zona)}` : "";
    return `<div class="kick"><span>Gempa terpilih · katalog USGS</span><button type="button" class="linkbtn x" data-act="tutup">Tutup</button></div>
      <div class="mrow"><div class="bigm" style="color:${WARNA_K[e.k]}"><small>M</small>${m1(e.m)}</div>
        <div class="dep">${e.d ?? "?"} km<span>${NAMA_K[e.k]}${e.mt ? ` · skala ${esc(e.mt)}` : ""}</span></div></div>
      <h2>${esc(e.tempat)}</h2>
      <div class="readout"><b>${fmtWaktu(e.t)}</b>${lokal}<br>${koordinat(e.lat, e.lon)}</div>
      <dl class="facts">
        <dt>Wilayah</dt><dd>${wilayah}</dd>
        <dt>Kota terdekat</dt><dd>${kota}</dd>
        <dt>Energi</dt><dd>setara ${GL.teksTNT(GL.energiJoule(e.m))}</dd>
        <dt>Di sekitar</dt><dd>${sekitar} gempa lain dalam 100 km (sesuai filter)</dd>
        <dt>Susulan</dt><dd>${ss.daftar.length} gempa dalam ${GL.angka(ss.km)} km dan ${GL.angka(ss.hari)} hari${ss.berjalan ? ", jendela masih berjalan" : ""}</dd>
      </dl>
      <div class="cardacts">
        ${ss.daftar.length ? `<button type="button" class="btn" data-act="sorot" aria-pressed="${aktif}">${aktif ? "Hentikan sorotan" : "Sorot gempa susulan"}</button>` : ""}
        ${e.url ? `<a class="btn ext" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">Halaman USGS (tab baru)</a>` : ""}
      </div>`;
  }

  perbaruiWaktuRelatif() {
    const el = this.ui.card.querySelector("[data-ui-rel]");
    if (el && !el.querySelector("button")) el.textContent = lalu(+el.dataset.uiRel);
    this.renderStatus();
  }

  // ------------------------------------------------------------------ status, filter, daftar
  renderStatus() {
    const g = this.data?.galat || {};
    const dot = this.ui["status-dot"], txt = this.ui["status-text"];
    if (!this.data) return;
    if (g.usgs || g.bmkg) {
      dot.dataset.state = "galat";
      txt.textContent = g.usgs && g.bmkg ? "Katalog USGS dan sebagian data BMKG gagal dimuat" : g.usgs ? "Katalog USGS gagal dimuat" : "Sebagian data BMKG gagal dimuat";
    } else if (this.data.contoh) {
      dot.dataset.state = "contoh";
      txt.textContent = "Mode data contoh (offline), bukan data terkini";
    } else {
      dot.dataset.state = "ok";
      const jam = new Intl.DateTimeFormat("id-ID", { timeZone: TZ.WIB, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(this.data.diambil));
      txt.textContent = `Diambil ${jam} WIB (${lalu(Date.parse(this.data.diambil))}), otomatis tiap 5 menit`;
    }
  }

  renderFilter() {
    const s = this.state;
    this.$$("[data-ui=periode] button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.v === s.periode)));
    this.$$("[data-ui=kelas] button").forEach((b) => b.setAttribute("aria-pressed", String(s.kelas[+b.dataset.v])));
    this.$$("[data-ui=sumber] button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === s.sumber)));
    this.ui.mag.value = s.mmin;
    this.ui["mag-out"].textContent = d1(s.mmin);
    this.ui.cari.value = s.cari;
    this.ui.urut.textContent = s.urut === "waktu" ? "Urut: terbaru" : "Urut: terbesar";
    const bmkg = s.sumber !== "katalog";
    this.$$("[data-ui=filters] button, [data-ui=filters] input, [data-ui=filters] select").forEach((el) => { el.disabled = bmkg; });
    this.renderResetNote();
  }

  renderOpsiPulau() {
    const s = this.state;
    const dasar = this.semua.filter((e) => {
      if (e.t < this.sekarang() - s.periode * 864e5 || e.m < s.mmin - 1e-9 || !s.kelas[e.k]) return false;
      return !s.cari || e.cari.includes(s.cari);
    });
    const hitung = Object.fromEntries(PULAU.map((p) => [p, 0]));
    for (const e of dasar) hitung[e.pulau] = (hitung[e.pulau] || 0) + 1;
    this.ui.pulau.innerHTML = `<option value="semua">Semua (${GL.angka(dasar.length)})</option>` +
      PULAU.map((p) => `<option value="${p}">${p} (${GL.angka(hitung[p] || 0)})</option>`).join("");
    this.ui.pulau.value = s.pulau;
  }

  bukanAwal() {
    const s = this.state;
    return s.periode !== AWAL.periode || s.mmin !== AWAL.mmin || s.kelas.some((k) => !k) || s.pulau !== "semua" || s.cari !== "";
  }

  renderResetNote() {
    const n = this.ui.fnote;
    if (this.state.sumber !== "katalog") {
      n.innerHTML = "Filter berlaku untuk katalog USGS. Daftar BMKG menampilkan 15 kejadian terakhir apa adanya.";
      n.hidden = false;
    } else if (this.bukanAwal()) {
      n.innerHTML = `Filter diubah. <button type="button" class="linkbtn" data-act="reset">Kembalikan filter awal</button>`;
      n.hidden = false;
    } else {
      n.hidden = true;
    }
  }

  urutkan(daftar) {
    return [...daftar].sort(this.state.urut === "waktu" ? (a, b) => b.t - a.t : (a, b) => b.m - a.m || b.t - a.t);
  }

  renderDaftar() {
    const s = this.state;
    const daftar = this.urutkan(this.sumberAktif());
    const g = this.data?.galat || {};
    this.ui.jumlah.textContent = s.sumber === "katalog"
      ? `${GL.angka(daftar.length)} gempa`
      : `${daftar.length} kejadian terakhir`;
    if (!daftar.length) {
      let isi;
      if (s.sumber === "katalog" && g.usgs) isi = `Katalog USGS tidak dapat diambil. <br><button type="button" class="btn" data-act="muat-ulang">Coba lagi</button>`;
      else if (s.sumber !== "katalog" && g.bmkg) isi = `Data BMKG tidak dapat diambil. <br><button type="button" class="btn" data-act="muat-ulang">Coba lagi</button>`;
      else if (!this.data) isi = "Memuat daftar gempa.";
      else isi = `Tidak ada gempa yang cocok dengan filter ini.<br><button type="button" class="btn" data-act="reset">Kembalikan filter awal</button>`;
      this.ui.list.innerHTML = `<li class="empty">${isi}</li>`;
      return;
    }
    const tampil = daftar.slice(0, s.tampil);
    const pilihId = s.pilih?.id;
    this.ui.list.innerHTML = tampil.map((e) => `<li><button type="button" class="item" data-id="${e.id}" aria-current="${e.id === pilihId}">
      <span class="m"><i class="sw" style="background:${WARNA_K[e.k]}"></i>${m1(e.m)}</span>
      <span class="w">${esc(e.tempat || rapikanBMKG(e.wilayah))}<small>${fmtWaktu(e.t, "WIB", false)} · ${e.d ?? "?"} km${e.prov ? ` · ${esc(e.prov)}` : ""}</small></span>
      <span class="ago">${lalu(e.t, true)}</span></button></li>`).join("") +
      (daftar.length > tampil.length ? `<li><button type="button" class="btn more" data-act="lebih">Tampilkan ${Math.min(BATAS_DAFTAR, daftar.length - tampil.length)} lagi (${GL.angka(daftar.length - tampil.length)} tersisa)</button></li>` : "");
  }

  tandaiDaftar() {
    const id = this.state.pilih?.id;
    this.$$(".item").forEach((b) => b.setAttribute("aria-current", String(b.dataset.id === id)));
    const el = this.ui.list.querySelector(`[data-id="${CSS.escape(id || "")}"]`);
    if (el) {
      // gulir hanya di dalam daftar; scrollIntoView ikut menggulir halaman Streamlit
      const rail = this.$(".rail");
      const top = el.getBoundingClientRect().top - rail.getBoundingClientRect().top + rail.scrollTop;
      if (top < rail.scrollTop + 120 || top + el.offsetHeight > rail.scrollTop + rail.clientHeight) {
        rail.scrollTop = top - rail.clientHeight / 2;
      }
    }
  }

  cariEvent(id) {
    return this.byId?.get(id) || ["terbaru", "terkini", "dirasakan"].flatMap((k) => this.bmkg[k]).find((e) => e.id === id);
  }

  // ------------------------------------------------------------------ KPI
  renderKpi() {
    const s = this.state;
    const d = this.sumberAktif();
    if (!d.length) { this.ui.kpis.innerHTML = `<div><div class="v">0</div><div class="k">gempa cocok</div></div>`; return; }
    const besar = d.reduce((a, b) => (b.m > a.m ? b : a));
    const dangkal = d.filter((e) => e.k === 0).length;
    const energi = d.reduce((a, e) => a + GL.energiJoule(e.m), 0);
    const label = s.sumber === "katalog" ? `${s.periode === 1 ? "24 jam" : s.periode === 365 ? "1 tahun" : s.periode + " hari"}, M ${d1(s.mmin)}+` : "BMKG, 15 terakhir";
    this.ui.kpis.innerHTML = `
      <div><div class="v">${GL.angka(d.length)}</div><div class="k">gempa · ${label}</div></div>
      <div><div class="v">M ${m1(besar.m)}</div><div class="k" title="${esc(besar.tempat || rapikanBMKG(besar.wilayah))}">terbesar · ${esc(besar.prov || besar.tempat || rapikanBMKG(besar.wilayah))}</div></div>
      <div><div class="v">${Math.round((100 * dangkal) / d.length)}%</div><div class="k">dangkal (&lt;60 km)</div></div>
      <div><div class="v">${GL.teksTNT(energi).replace(" ton TNT", "").replace(" kg TNT", " kg")}</div><div class="k">energi total, ton TNT</div></div>`;
  }

  // ------------------------------------------------------------------ panel analisis
  renderPanel() {
    const t = this.state.tab;
    this.$$("[role=tab]").forEach((b) => {
      const on = b.dataset.tab === t;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (t !== "kota") { this.lyr.lingkaranKota?.remove(); this._kotaTerakhir = null; }
    const fn = { ringkasan: this.panelRingkasan, penampang: this.panelPenampang, energi: this.panelEnergi,
      gr: this.panelGR, kota: this.panelKota, data: this.panelData }[t];
    fn.call(this);
  }

  ukuran(el) {
    const r = el.getBoundingClientRect();
    return { w: Math.max(240, r.width), h: Math.max(140, r.height) };
  }

  sumbuY(ticks, y, x0, x1, fmt = (v) => v) {
    return ticks.map((v) => `<line class="gr" x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${x0 - 6}" y="${y(v) + 3.5}" text-anchor="end">${fmt(v)}</text>`).join("");
  }

  titikHTML(e, x, y, r) {
    const pilih = this.state.pilih?.id === e.id;
    return `<circle class="hit" data-id="${e.id}" data-tip="M ${m1(e.m)} · ${e.d ?? "?"} km|${esc(e.tempat || rapikanBMKG(e.wilayah))}|${fmtWaktu(e.t)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${WARNA_K[e.k]}" stroke="${pilih ? "#fff" : "#0e1317"}" stroke-width="${pilih ? 2 : 1}"/>`;
  }

  kosong(pesan) {
    this.ui.panel.innerHTML = `<p class="empty">${pesan}</p>`;
  }

  panelRingkasan() {
    const d = this.sumberAktif();
    if (!d.length) return this.kosong("Tidak ada gempa untuk diringkas. Ubah filter di panel kiri.");
    const s = this.state;
    this.ui.panel.innerHTML = `<div class="cols" style="grid-template-columns:1.45fr 1fr .95fr">
      <figure><h3>Magnitudo terhadap waktu<span>klik titik untuk detail</span></h3><div class="chart" data-c="mt"></div></figure>
      <figure><h3 data-c="judul-hari">Jumlah gempa<span></span></h3><div class="chart" data-c="hari"></div></figure>
      <figure><h3>Per wilayah<span>klik untuk memfilter</span></h3><div data-c="wil"></div></figure></div>`;
    // magnitudo vs waktu
    const el = this.ui.panel.querySelector("[data-c=mt]");
    const { w, h } = this.ukuran(el);
    const P = { l: 34, r: 10, t: 8, b: 22 };
    const t1 = s.sumber === "katalog" ? this.sekarang() : Math.max(...d.map((e) => e.t));
    const t0 = s.sumber === "katalog" ? t1 - s.periode * 864e5 : Math.min(...d.map((e) => e.t));
    const mmin = Math.floor(Math.min(...d.map((e) => e.m))), mmax = Math.ceil(Math.max(...d.map((e) => e.m)) + 0.2);
    const x = lin(t0, t1, P.l, w - P.r), y = lin(mmin, mmax, h - P.b, P.t);
    const xt = niceTicks(t0, t1, 4).length ? Array.from({ length: 5 }, (_, i) => t0 + (i * (t1 - t0)) / 4) : [];
    let svg = this.sumbuY(niceTicks(mmin, mmax, 4), y, P.l, w - P.r, (v) => v.toFixed(0));
    svg += xt.map((v) => `<text class="ax" x="${x(v)}" y="${h - 6}" text-anchor="middle">${fmtTanggal(v)}</text>`).join("");
    const urut = [...d].sort((a, b) => a.m - b.m);
    svg += urut.map((e) => this.titikHTML(e, x(e.t), y(e.m), Math.max(2.5, Math.min(7, (e.m - 1.5) * 1.2)))).join("");
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Grafik magnitudo terhadap waktu">${svg}</svg>`;

    // jumlah per hari / minggu
    const el2 = this.ui.panel.querySelector("[data-c=hari]");
    const { w: w2, h: h2 } = this.ukuran(el2);
    const mingguan = (t1 - t0) / 864e5 > 60;
    const lebar = (mingguan ? 7 : 1) * 864e5;
    const nb = Math.max(1, Math.ceil((t1 - t0) / lebar));
    const cnt = new Array(nb).fill(0);
    for (const e of d) { const i = Math.min(nb - 1, Math.floor((e.t - t0) / lebar)); if (i >= 0) cnt[i]++; }
    this.ui.panel.querySelector("[data-c=judul-hari] span").textContent = mingguan ? "per minggu" : "per hari";
    const cmax = Math.max(1, ...cnt);
    const Q = { l: 30, r: 8, t: 8, b: 22 };
    const xb = lin(0, nb, Q.l, w2 - Q.r), yb = lin(0, cmax, h2 - Q.b, Q.t);
    const bw = Math.max(1, (w2 - Q.l - Q.r) / nb - 1);
    let s2 = this.sumbuY(niceTicks(0, cmax, 3), yb, Q.l, w2 - Q.r, (v) => GL.angka(v));
    s2 += cnt.map((c, i) => `<rect data-tip="${fmtTanggal(t0 + i * lebar)}${mingguan ? " (seminggu)" : ""}|${c} gempa" x="${xb(i).toFixed(1)}" y="${yb(c).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, h2 - Q.b - yb(c)).toFixed(1)}" fill="#7d8a97"/>`).join("");
    s2 += [0, Math.floor(nb / 2), nb - 1].map((i) => `<text class="ax" x="${xb(i) + bw / 2}" y="${h2 - 6}" text-anchor="middle">${fmtTanggal(t0 + i * lebar)}</text>`).join("");
    el2.innerHTML = `<svg viewBox="0 0 ${w2} ${h2}" role="img" aria-label="Jumlah gempa per periode">${s2}</svg>`;

    // per wilayah
    const hitung = PULAU.map((p) => ({ p, n: d.filter((e) => e.pulau === p).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
    const nmax = Math.max(...hitung.map((x) => x.n));
    const aktif = s.pulau;
    this.ui.panel.querySelector("[data-c=wil]").innerHTML = `<ul class="rank">${hitung.map((x) =>
      `<li><button type="button" data-act="pulau" data-v="${x.p}" aria-pressed="${aktif === x.p}" ${s.sumber !== "katalog" ? "disabled" : ""}>
        <span>${GL.angka(x.n)}</span><span>${x.p}${aktif === x.p ? " (aktif)" : ""}</span><span class="bar" style="width:${(100 * x.n) / nmax}%;background:#7d8a97"></span></button></li>`).join("")}</ul>`;
  }

  panelPenampang() {
    const d = this.sumberAktif();
    if (!d.length) return this.kosong("Tidak ada gempa untuk penampang. Ubah filter di panel kiri.");
    const s = this.state;
    const bujur = s.penampang === "bujur";
    this.ui.panel.innerHTML = `<div class="cols" style="grid-template-columns:1fr 250px">
      <figure><h3>Kedalaman hiposenter terhadap ${bujur ? "bujur (barat ke timur)" : "lintang (selatan ke utara)"}<span>km</span></h3><div class="chart" data-c="pn"></div></figure>
      <figure><div class="ctl"><div class="seg small" role="group" aria-label="Arah penampang" style="width:100%">
        <button type="button" data-act="penampang" data-v="bujur" aria-pressed="${bujur}">Barat ke timur</button>
        <button type="button" data-act="penampang" data-v="lintang" aria-pressed="${!bujur}">Selatan ke utara</button></div></div>
        <figcaption>Setiap titik satu gempa, diproyeksikan ke ${bujur ? "bujur" : "lintang"}. Gempa menengah dan dalam yang membentuk garis miring menandai lempeng yang menunjam (zona Wadati-Benioff). Pilih satu wilayah di filter agar penampangnya lebih tajam, misalnya Jawa dengan arah selatan ke utara.</figcaption></figure></div>`;
    const el = this.ui.panel.querySelector("[data-c=pn]");
    const { w, h } = this.ukuran(el);
    const P = { l: 44, r: 10, t: 10, b: 22 };
    const key = bujur ? "lon" : "lat";
    const vmin = Math.min(...d.map((e) => e[key])), vmax = Math.max(...d.map((e) => e[key]));
    const dmax = Math.max(100, Math.ceil(Math.max(...d.map((e) => e.d || 0)) / 100) * 100);
    const x = lin(vmin - 0.5, vmax + 0.5, P.l, w - P.r), y = lin(0, dmax, P.t, h - P.b);
    let svg = this.sumbuY(niceTicks(0, dmax, 4), y, P.l, w - P.r);
    [[0, 60], [60, 300], [300, dmax]].forEach(([a, b], i) => { if (a < dmax) svg += `<rect x="${P.l - 4}" y="${y(a)}" width="4" height="${y(Math.min(b, dmax)) - y(a)}" fill="${WARNA_K[i]}"/>`; });
    svg += niceTicks(vmin, vmax, 6).map((v) => `<text class="ax" x="${x(v)}" y="${h - 6}" text-anchor="middle">${Math.abs(v)}°${bujur ? "" : v >= 0 ? " LU" : " LS"}</text>`).join("");
    svg += [...d].sort((a, b) => b.m - a.m).map((e) => this.titikHTML(e, x(e[key]), y(e.d || 0), Math.max(2, Math.min(7, (e.m - 1.5) * 1.1)))).join("");
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Penampang kedalaman gempa">${svg}</svg>`;
  }

  panelEnergi() {
    const d = this.sumberAktif();
    if (!d.length) return this.kosong("Tidak ada gempa untuk dihitung energinya. Ubah filter di panel kiri.");
    const urut = [...d].sort((a, b) => a.t - b.t);
    const total = urut.reduce((a, e) => a + GL.energiJoule(e.m), 0);
    const top = [...d].sort((a, b) => b.m - a.m).slice(0, 5);
    const largest = 100 * GL.energiJoule(top[0].m) / total;
    const share = Math.min(100, 100 * top.reduce((s,e) => s + GL.energiJoule(e.m),0) / total);
    const concentration = `<div aria-hidden="true" style="margin:12px 0 6px;height:8px;border-radius:6px;background:linear-gradient(to right,#ffc64a ${largest}%,#79c0ff ${largest}% ${share}%,#485161 ${share}%)"></div>
      <strong style="color:#ffc64a">Terbesar ${GL.angka(largest,1)}%</strong>
      ${top.length > 1 ? ` · <span style="color:#79c0ff">${top.length} terbesar ${GL.angka(share,1)}% termasuk yang pertama</span>` : ''}
      dari estimasi energi pada filter ini.`;
    this.ui.panel.innerHTML = `<div class="cols" style="grid-template-columns:1.4fr 1fr">
      <figure><h3>Energi kumulatif yang dilepaskan<span>ton TNT</span></h3><div class="chart" data-c="en"></div>
        <figcaption>log E = 1,5 M + 4,8 (joule). Kenaikan satu unit magnitudo setara dengan sekitar 32 kali energi. ${concentration}</figcaption></figure>
      <figure><h3>Penyumbang terbesar<span>bagian dari total</span></h3><ul class="rank">${top.map((e) => {
        const p = (100 * GL.energiJoule(e.m)) / total;
        return `<li><button type="button" data-id="${e.id}"><span><i class="sw" style="background:${WARNA_K[e.k]}"></i> <b>${m1(e.m)}</b></span><span>${esc(e.tempat || rapikanBMKG(e.wilayah))}<br><small class="muted">${fmtWaktu(e.t, "WIB", false)}</small></span><span>${GL.angka(p, p < 10 ? 1 : 0)}%</span></button></li>`;
      }).join("")}</ul><p class="muted" style="margin:8px 0 0">Total: ${GL.teksTNT(total)} dari ${GL.angka(d.length)} gempa.</p></figure></div>`;
    const el = this.ui.panel.querySelector("[data-c=en]");
    const { w, h } = this.ukuran(el);
    const P = { l: 52, r: 12, t: 10, b: 22 };
    const t0 = urut[0].t, t1 = Math.max(urut[urut.length - 1].t, this.sekarang());
    const ton = total / GL.TON_TNT;
    const x = lin(t0, t1, P.l, w - P.r), y = lin(0, ton * 1.05, h - P.b, P.t);
    const fmt = (v) => (v >= 1e6 ? `${GL.angka(v / 1e6, 1)} jt` : v >= 1e3 ? `${GL.angka(v / 1e3, 0)} rb` : GL.angka(v));
    let svg = this.sumbuY(niceTicks(0, ton * 1.05, 4), y, P.l, w - P.r, fmt);
    let kum = 0, path = `M${x(t0)},${y(0)}`;
    const titik = [];
    for (const e of urut) {
      kum += GL.energiJoule(e.m) / GL.TON_TNT;
      path += `H${x(e.t).toFixed(1)}V${y(kum).toFixed(1)}`;
      if (top.includes(e)) titik.push([e, kum]);
    }
    path += `H${x(t1)}`;
    svg += `<path d="${path}V${y(0)}Z" fill="#79c0ff" opacity=".13"/><path d="${path}" fill="none" stroke="#e8ecef" stroke-width="1.6"/>`;
    svg += titik.map(([e, v]) => this.titikHTML(e, x(e.t), y(v), 4.5)).join("");
    svg += [t0, (t0 + t1) / 2, t1].map((v) => `<text class="ax" x="${x(v)}" y="${h - 6}" text-anchor="middle">${fmtTanggal(v)}</text>`).join("");
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Energi kumulatif">${svg}</svg>`;
  }

  panelGR() {
    const d = this.sumberAktif();
    const s = this.state;
    if (s.sumber !== "katalog") return this.kosong("Analisis Gutenberg-Richter butuh katalog yang lengkap. Pilih sumber Katalog di panel kiri.");
    if (d.length < 20) return this.kosong("Terlalu sedikit gempa untuk analisis Gutenberg-Richter. Perpanjang periode atau turunkan magnitudo minimum.");
    const mags = d.map((e) => e.m);
    const fmd = GL.distribusi(mags);
    const mc = GL.mcMaxc(mags);
    const hb = GL.nilaiB(mags, mc);
    const potong = s.mmin > 2.5 && mc - s.mmin < 0.25;
    this.ui.panel.innerHTML = `<div class="cols" style="grid-template-columns:1.5fr 1fr">
      <figure><h3>Distribusi magnitudo-frekuensi<span>skala log</span></h3><div class="chart" data-c="gr"></div></figure>
      <figure><div class="metrics">
        ${hb ? `<div><div class="v">${GL.angka(hb.b, 2)} ± ${GL.angka(hb.sigma, 2)}</div><div class="k">b-value (maximum likelihood Aki-Utsu, galat Shi dan Bolt)</div></div>
        <div><div class="v">${GL.angka(hb.mc, 1)}</div><div class="k">magnitudo kelengkapan Mc (kurvatur maksimum + 0,2)</div></div>
        <div><div class="v">${GL.angka(hb.n)}</div><div class="k">gempa di atas Mc, a-value ${GL.angka(hb.a, 2)}</div></div>`
        : `<p class="warn">Gempa di atas Mc (${GL.angka(mc, 1)}) kurang dari 50, b-value tidak diestimasi. Perpanjang periode.</p>`}
        ${potong ? `<p class="warn">Magnitudo minimum filter (${d1(s.mmin)}) memotong distribusi, sehingga Mc tidak bisa diestimasi dengan benar.<br><button type="button" class="btn" data-act="mag-25" style="margin-top:6px">Set magnitudo minimum ke 2,5</button></p>` : ""}
        <p class="muted" style="margin:0">b ≈ 1 berarti jumlah gempa turun sekitar 10 kali lipat setiap kenaikan satu magnitudo. Katalog USGS berasal dari jaringan global, jadi gempa kecil di Indonesia tidak semuanya tercatat; Mc pada grafik ini adalah batas kelengkapannya.</p>
      </div></figure></div>`;
    const el = this.ui.panel.querySelector("[data-c=gr]");
    const { w, h } = this.ukuran(el);
    const P = { l: 40, r: 12, t: 10, b: 24 };
    const m0 = fmd[0].m, m1_ = fmd[fmd.length - 1].m;
    const nmax = fmd[0].kum;
    const x = lin(m0 - 0.1, m1_ + 0.1, P.l, w - P.r);
    const ly = (v) => Math.log10(v);
    const y = (v) => lin(0, ly(nmax) + 0.1, h - P.b, P.t)(ly(Math.max(v, 1)));
    let svg = "";
    for (let p = 0; 10 ** p <= nmax * 1.2; p++) svg += `<line class="gr" x1="${P.l}" x2="${w - P.r}" y1="${y(10 ** p)}" y2="${y(10 ** p)}"/><text class="ax" x="${P.l - 6}" y="${y(10 ** p) + 3.5}" text-anchor="end">${GL.angka(10 ** p)}</text>`;
    svg += niceTicks(m0, m1_, 6).map((v) => `<text class="ax" x="${x(v)}" y="${h - 8}" text-anchor="middle">${d1(v)}</text>`).join("");
    svg += `<line x1="${x(mc)}" x2="${x(mc)}" y1="${P.t}" y2="${h - P.b}" stroke="#9aa6b2" stroke-dasharray="4 3"/><text class="ax-t" x="${x(mc) + 5}" y="${P.t + 10}">Mc ${d1(mc)}</text>`;
    if (hb) svg += `<line x1="${x(mc)}" y1="${y(10 ** (hb.a - hb.b * mc))}" x2="${x(m1_)}" y2="${y(10 ** (hb.a - hb.b * m1_))}" stroke="#ffffff" stroke-width="1.6"/>`;
    svg += fmd.filter((b) => b.n > 0).map((b) => `<rect data-tip="M ${d1(b.m)}|${b.n} gempa di bin ini" x="${x(b.m) - 2.5}" y="${y(b.n) - 2.5}" width="5" height="5" fill="#7d8a97"/>`).join("");
    svg += fmd.map((b) => `<circle data-tip="M ≥ ${d1(b.m)}|${GL.angka(b.kum)} gempa" cx="${x(b.m)}" cy="${y(b.kum)}" r="3" fill="#e8ecef"/>`).join("");
    svg += `<text class="ax-t" x="${w - P.r}" y="${P.t + 10}" text-anchor="end">● kumulatif N(≥M)   ■ per bin 0,1</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Distribusi magnitudo-frekuensi">${svg}</svg>`;
  }

  panelKota() {
    const s = this.state;
    const k = this.kota.find((x) => x.nama === s.kota) || this.kota[0];
    const d = this.sumberAktif().map((e) => ({ e, km: GL.jarak(k.lat, k.lon, e.lat, e.lon) })).filter((x) => x.km <= s.radius).sort((a, b) => a.km - b.km);
    const besar = d.reduce((a, b) => (!a || b.e.m > a.e.m ? b : a), null);
    const opsi = [...this.kota].sort((a, b) => a.nama.localeCompare(b.nama)).map((x) => `<option ${x.nama === k.nama ? "selected" : ""}>${esc(x.nama)}</option>`).join("");
    this.ui.panel.innerHTML = `<div class="cols" style="grid-template-columns:300px 1fr">
      <figure><div class="ctl" style="display:grid;gap:8px">
        <label class="flabel" for="kota-pilih" style="margin:0">Kota</label>
        <select id="kota-pilih" data-act="kota">${opsi}</select>
        <span class="flabel" style="margin:0">Radius</span>
        <div class="seg small" role="group" aria-label="Radius dari kota">${[100, 250, 500].map((r) => `<button type="button" data-act="radius" data-v="${r}" aria-pressed="${r === s.radius}">${r} km</button>`).join("")}</div></div>
        <div class="metrics" style="margin-top:8px">
          <div><div class="v">${GL.angka(d.length)}</div><div class="k">gempa dalam ${s.radius} km dari ${esc(k.nama)} (sesuai filter)</div></div>
          ${besar ? `<div><div class="v">M ${m1(besar.e.m)}</div><div class="k">terbesar, ${GL.angka(besar.km)} km dari kota</div></div>` : ""}
        </div></figure>
      <figure><h3>Gempa terdekat dari ${esc(k.nama)}<span>klik untuk melihat di peta</span></h3>
        ${d.length ? `<ul class="rank">${d.slice(0, 25).map(({ e, km }) => `<li><button type="button" data-id="${e.id}"><span><i class="sw" style="background:${WARNA_K[e.k]}"></i> <b>${m1(e.m)}</b></span><span>${esc(e.tempat || rapikanBMKG(e.wilayah))}<br><small class="muted">${fmtWaktu(e.t, "WIB", false)} · ${e.d ?? "?"} km</small></span><span>${GL.angka(km)} km</span></button></li>`).join("")}</ul>`
        : `<p class="muted">Tidak ada gempa dalam ${s.radius} km dari ${esc(k.nama)} untuk filter ini. Perbesar radius atau perpanjang periode.</p>`}
      </figure></div>`;
    this.lyr.lingkaranKota?.remove();
    this.lyr.lingkaranKota = window.L.circle([k.lat, k.lon], { radius: s.radius * 1000, color: "#ffffff", weight: 1, dashArray: "3 5", fill: false, interactive: false }).addTo(this.map);
    const kunci = `${k.nama}|${s.radius}`;
    if (this._kotaTerakhir !== kunci) {
      this._kotaTerakhir = kunci;
      this.map.flyToBounds(this.lyr.lingkaranKota.getBounds(), { duration: 0.6, padding: [30, 30], animate: GERAK() });
    }
  }

  panelData() {
    const d = this.sumberAktif();
    if (!d.length) return this.kosong("Tidak ada baris data untuk filter ini.");
    const { k, arah } = this.state.tblUrut;
    const kol = [["t", "Waktu (WIB)"], ["m", "M", "num"], ["d", "Kedalaman (km)", "num"], ["tempat", "Lokasi"], ["prov", "Provinsi"]];
    const urut = [...d].sort((a, b) => {
      const va = k === "tempat" ? (a.tempat || rapikanBMKG(a.wilayah)) : a[k], vb = k === "tempat" ? (b.tempat || rapikanBMKG(b.wilayah)) : b[k];
      return (va > vb ? 1 : va < vb ? -1 : 0) * arah;
    }).slice(0, 300);
    this.ui.panel.innerHTML = `<div class="tbl-wrap"><div class="tbl-acts">
      <button type="button" class="btn" data-act="unduh-csv">Unduh CSV</button>
      <button type="button" class="btn" data-act="unduh-geojson">Unduh GeoJSON</button>
      <span>${GL.angka(d.length)} baris sesuai filter${d.length > 300 ? ", 300 pertama ditampilkan (unduhan berisi semua)" : ""}</span></div>
      <table><thead><tr>${kol.map(([kk, lab, cls]) => `<th class="${cls || ""}" aria-sort="${kk === k ? (arah > 0 ? "ascending" : "descending") : "none"}"><button type="button" data-act="tbl" data-v="${kk}">${lab}${kk === k ? (arah > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}</tr></thead>
      <tbody>${urut.map((e) => `<tr data-id="${e.id}"><td>${fmtWaktu(e.t, "WIB")}</td><td class="num"><i class="sw" style="background:${WARNA_K[e.k]}"></i> <b>${m1(e.m)}</b></td><td class="num">${e.d ?? ""}</td><td>${esc(e.tempat || rapikanBMKG(e.wilayah))}</td><td>${esc(e.prov || e.negara || "")}</td></tr>`).join("")}</tbody></table></div>`;
  }

  unduh(jenis) {
    const d = this.urutkan(this.sumberAktif());
    let isi, nama, tipe;
    if (jenis === "csv") {
      const kol = ["waktu_utc", "waktu_wib", "magnitudo", "tipe_magnitudo", "kedalaman_km", "lintang", "bujur", "lokasi", "provinsi", "kelompok_pulau", "kota_terdekat", "jarak_kota_km", "id", "url"];
      const q = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
      isi = [kol.join(",")].concat(d.map((e) => [new Date(e.t).toISOString(), fmtWaktu(e.t), e.m, e.mt, e.d, e.lat, e.lon, e.tempat || rapikanBMKG(e.wilayah), e.prov, e.pulau, e.kota, e.jk, e.id, e.url].map(q).join(","))).join("\n");
      nama = "gempa_indonesia.csv"; tipe = "text/csv";
    } else {
      isi = JSON.stringify({ type: "FeatureCollection", features: d.map((e) => ({ type: "Feature", geometry: { type: "Point", coordinates: [e.lon, e.lat, e.d] },
        properties: { waktu_utc: new Date(e.t).toISOString(), magnitudo: e.m, lokasi: e.tempat || rapikanBMKG(e.wilayah), provinsi: e.prov, id: e.id } })) });
      nama = "gempa_indonesia.geojson"; tipe = "application/geo+json";
    }
    const url = URL.createObjectURL(new Blob([isi], { type: tipe }));
    const a = document.createElement("a");
    a.href = url; a.download = nama;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ------------------------------------------------------------------ putar ulang
  putar() {
    const p = this.state.putar;
    const tombol = this.root.querySelector("[data-act=putar]");
    if (p.aktif) { this.jeda(); return; }
    if (p.pos >= 1000) p.pos = 0;
    p.aktif = true;
    tombol.textContent = "Jeda"; tombol.setAttribute("aria-pressed", "true");
    this.root.querySelector("[data-act=putar-selesai]").hidden = false;
    this.timer = setInterval(() => {
      p.pos = Math.min(1000, p.pos + 1000 / 120);
      this.ui["play-range"].value = p.pos;
      this.renderPutar();
      if (p.pos >= 1000) this.jeda();
    }, 100);
  }

  jeda() {
    clearInterval(this.timer);
    this.state.putar.aktif = false;
    const tombol = this.root.querySelector("[data-act=putar]");
    tombol.textContent = "Putar ulang"; tombol.setAttribute("aria-pressed", "false");
  }

  selesaiPutar() {
    this.jeda();
    this.state.putar.pos = 1000;
    this.ui["play-range"].value = 1000;
    this.root.querySelector("[data-act=putar-selesai]").hidden = true;
    this.renderPutar();
  }

  renderPutar() {
    const b = this.batasPutar();
    this.ui["play-t"].textContent = b ? `sampai ${fmtWaktu(b)}` : "";
    this.renderPeta();
  }

  // ------------------------------------------------------------------ kontrol
  pasangKontrol() {
    const r = this.root, s = this.state;
    let tunda;
    r.addEventListener("click", (ev) => {
      const t = ev.target.closest("button, [data-id], tr[data-id]");
      if (!t || t.disabled) return;
      const act = t.dataset.act;
      const grup = t.closest("[data-ui]")?.dataset.ui;
      if (grup === "periode") { s.periode = +t.dataset.v; this.renderFilter(); this.terapkan(); return; }
      if (grup === "kelas") {
        const i = +t.dataset.v;
        s.kelas[i] = !s.kelas[i];
        if (!s.kelas.some(Boolean)) s.kelas = [true, true, true];
        this.renderFilter(); this.terapkan(); return;
      }
      if (grup === "sumber") {
        s.sumber = t.dataset.v; s.pilih = null; s.sorot = null; this.lyr.lingkaran.clearLayers(); this.ui.banner.hidden = true;
        this.map.closePopup(); this.selesaiPutar(); this.renderFilter(); this.terapkan(); this.renderCard(); return;
      }
      switch (act) {
        case "muat-ulang":
          this.ui["status-dot"].dataset.state = "muat";
          this.ui["status-text"].textContent = "Memuat ulang data";
          this.trigger?.("muat_ulang", Date.now());
          return;
        case "reset":
          Object.assign(s, { ...AWAL, kelas: [...AWAL.kelas] }); this.renderFilter(); this.terapkan(); return;
        case "urut": s.urut = s.urut === "waktu" ? "besar" : "waktu"; this.renderFilter(); this.renderDaftar(); return;
        case "lebih": s.tampil += BATAS_DAFTAR; this.renderDaftar(); return;
        case "tutup": this.lepas(); return;
        case "detail":
          this.renderCard();
          if (matchMedia("(max-width: 900px)").matches) this.ui.card.scrollIntoView({ block: "start" });
          this.ui.card.querySelector("button, a")?.focus({ preventScroll: true });
          return;
        case "sorot": if (s.pilih) this.sorotSusulan(s.pilih); return;
        case "sorot-henti": this.hentikanSorot(); return;
        case "shakemap": {
          const b = s.pilih && s.pilih.sumber !== "katalog" ? s.pilih : this.bmkg.terbaru[0];
          this.ui["dlg-img"].src = b.shakemap;
          this.ui["dlg-title"].textContent = `Peta guncangan BMKG, M ${m1(b.m)} ${rapikanBMKG(b.wilayah)}`;
          this.ui.dlg.showModal(); return;
        }
        case "lihat-bmkg": {
          const b = this.cariEvent(t.dataset.id);
          if (b) { this.map.flyTo([b.lat, b.lon], 7, { duration: 0.6, animate: GERAK() }); this.sorotBMKG(b); }
          return;
        }
        case "lapisan": {
          const open = !this.ui.layers.classList.contains("open");
          this.ui.layers.classList.toggle("open", open); t.setAttribute("aria-expanded", String(open)); return;
        }
        case "putar": this.putar(); return;
        case "putar-selesai": this.selesaiPutar(); return;
        case "pulau": s.pulau = s.pulau === t.dataset.v ? "semua" : t.dataset.v; this.renderFilter(); this.terapkan(); return;
        case "penampang": s.penampang = t.dataset.v; this.renderPanel(); return;
        case "radius": s.radius = +t.dataset.v; this.renderPanel(); return;
        case "mag-25": s.mmin = 2.5; this.renderFilter(); this.terapkan(); return;
        case "tbl": {
          const k = t.dataset.v;
          s.tblUrut = { k, arah: s.tblUrut.k === k ? -s.tblUrut.arah : k === "t" || k === "m" ? -1 : 1 };
          this.renderPanel(); return;
        }
        case "unduh-csv": this.unduh("csv"); return;
        case "unduh-geojson": this.unduh("geojson"); return;
        default: break;
      }
      if (t.getAttribute("role") === "tab") { s.tab = t.dataset.tab; this.renderPanel(); return; }
      const id = t.dataset.id;
      if (id) {
        const e = this.cariEvent(id);
        if (e) this.pilih(e);
      }
    });
    r.addEventListener("input", (ev) => {
      const t = ev.target;
      if (t === this.ui.mag) {
        s.mmin = +t.value; this.ui["mag-out"].textContent = d1(s.mmin);
        clearTimeout(tunda); tunda = setTimeout(() => { this.renderResetNote(); this.terapkan(); }, 120);
      } else if (t === this.ui.cari) {
        clearTimeout(tunda); tunda = setTimeout(() => { s.cari = t.value.trim().toLowerCase(); this.terapkan(); }, 200);
      } else if (t === this.ui["play-range"]) {
        this.jeda(); s.putar.pos = +t.value;
        this.root.querySelector("[data-act=putar-selesai]").hidden = s.putar.pos >= 1000;
        this.renderPutar();
      }
    });
    r.addEventListener("change", (ev) => {
      const t = ev.target;
      if (t === this.ui.pulau) { s.pulau = t.value; this.terapkan(); this.renderResetNote(); }
      else if (t.dataset.layer) { s.lapisan[t.dataset.layer] = t.checked; this.terapkanLapisan(); }
      else if (t.dataset.act === "kota") { s.kota = t.value; this.renderPanel(); }
    });
    r.addEventListener("keydown", (ev) => {
      if (ev.target.getAttribute?.("role") === "tab" && ["ArrowRight", "ArrowLeft", "Home", "End"].includes(ev.key)) {
        const tabs = this.$$("[role=tab]");
        let i = tabs.indexOf(ev.target);
        i = ev.key === "Home" ? 0 : ev.key === "End" ? tabs.length - 1 : (i + (ev.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        s.tab = tabs[i].dataset.tab; this.renderPanel(); tabs[i].focus(); ev.preventDefault();
      }
    });
    // Escape didengar di dokumen: setelah kartu digambar ulang, fokus bisa pindah ke body
    // sehingga event tidak lewat shadow root.
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape" || this.ui.dlg.open || !this.root.host?.isConnected) return;
      if (s.sorot) this.hentikanSorot();
      else if (s.putar.aktif || s.putar.pos < 1000) this.selesaiPutar();
      else if (s.pilih) this.lepas();
      else this.map.closePopup();
    });
    // tooltip grafik
    const tip = this.ui.tip;
    r.addEventListener("pointerover", (ev) => {
      const t = ev.target.closest?.("[data-tip]");
      if (!t) return;
      const [a, b, c] = t.dataset.tip.split("|");
      tip.innerHTML = `<b>${a}</b>${b ? `<br>${b}` : ""}${c ? `<br><span class="muted">${c}</span>` : ""}`;
      tip.hidden = false;
    });
    r.addEventListener("pointermove", (ev) => {
      if (tip.hidden) return;
      const box = this.$(".gi").getBoundingClientRect();
      const x = ev.clientX - box.left, y = ev.clientY - box.top;
      tip.style.left = `${Math.min(x + 12, box.width - 270)}px`;
      tip.style.top = `${y + 14}px`;
    });
    r.addEventListener("pointerout", (ev) => { if (ev.target.closest?.("[data-tip]")) tip.hidden = true; });
    // sorot titik di peta saat kursor di atas item daftar
    r.addEventListener("pointerover", (ev) => {
      const it = ev.target.closest?.(".item");
      if (!it) return;
      const e = this.cariEvent(it.dataset.id);
      if (!e) return;
      this.lyr.hover?.remove();
      this.lyr.hover = window.L.circleMarker([e.lat, e.lon], { pane: "sorot", radius: radius(e.m, this.map.getZoom()) + 5, color: "#9aa6b2", weight: 1.5, fill: false, interactive: false }).addTo(this.map);
    });
    r.addEventListener("pointerout", (ev) => { if (ev.target.closest?.(".item")) this.lyr.hover?.remove(); });
    // popup di peta berada di dalam root yang sama, jadi tombolnya ikut tertangani di atas
    new ResizeObserver(() => { clearTimeout(this._rz); this._rz = setTimeout(() => this.renderPanel(), 150); }).observe(this.ui.panel);
  }

  sorotBMKG(b) {
    this.state.pilih = b;
    this.renderSorotan();
    this.renderCard();
    this.bukaPopup(b);
    this.tandaiDaftar();
  }
}

export default function (component) {
  const { data, parentElement, setTriggerValue } = component;
  let app = parentElement.__gempaApp;
  if (!app) {
    app = new GempaApp(parentElement);
    parentElement.__gempaApp = app;
  }
  app.trigger = setTriggerValue;
  app.perbarui(data);
}

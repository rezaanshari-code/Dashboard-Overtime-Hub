let RECORDS, LOC_META;

async function boot(){
  const _v = Date.now();
  const [recRes, locRes] = await Promise.all([fetch('data.json?v='+_v), fetch('hub_coords.json?v='+_v)]);
  RECORDS = await recRes.json();
  LOC_META = await locRes.json();

const PALETTE = ["#0f9d8c","#e08b2e","#7b4fd6","#d64b6b","#3563e9","#1791b3","#c99a2e","#4f5fd6","#1f9d55","#8a5a3b","#3b8fa3","#a24fd6"];

// plugin label angka di chart — didaftarkan tapi dimatikan secara default,
// baru diaktifkan per-chart/per-dataset yang memang butuh (lihat renderTrend & renderTopSite)
if (typeof ChartDataLabels !== 'undefined' && typeof Chart !== 'undefined') {
  Chart.register(ChartDataLabels);
  Chart.defaults.set('plugins.datalabels', { display: false });
}
const fmtJt = v => (v/1e6).toLocaleString('id-ID', {minimumFractionDigits:1, maximumFractionDigits:1}) + 'Jt';
const fmtRp = v => 'Rp' + (v/1e6).toLocaleString('id-ID', {minimumFractionDigits:1, maximumFractionDigits:1}) + ' Jt';
function colorFor(name, list){ const i = list.indexOf(name); return PALETTE[i % PALETTE.length]; }

const IDR = n => 'Rp ' + Math.round(n).toLocaleString('id-ID');
const NUM = n => Math.round(n).toLocaleString('id-ID');
const H1 = n => (Math.round(n*10)/10).toLocaleString('id-ID');

const MONTH_NAMES = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
const MONTH_SHORT = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const DOW_ID = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];

let DATA_MIN = RECORDS.reduce((a,r)=> r.dt<a?r.dt:a, RECORDS[0].dt);
let DATA_MAX = RECORDS.reduce((a,r)=> r.dt>a?r.dt:a, RECORDS[0].dt);

// ---- location -> BU group membership (a location can appear in both) ----
const locByBu = {HCI:new Set(), AHI:new Set()};
RECORDS.forEach(r=>{ if(locByBu[r.bu]) locByBu[r.bu].add(r.loc); });

// State
const state = {
  start: DATA_MIN, end: DATA_MAX,
  hub: 'ALL',       // 'ALL' | 'HCI' | 'AHI'
  site: null,       // specific location name or null
  excludePalembangHci: false, // mode khusus: buang site "DC HUB PALEMBANG" (BU HCI) dari perhitungan
  view: 'overview'
};

const EXCLUDE_LOC = 'DC HUB PALEMBANG', EXCLUDE_BU = 'HCI';
function applyExclude(rows){
  if(!state.excludePalembangHci) return rows;
  return rows.filter(r => !(r.loc===EXCLUDE_LOC && r.bu===EXCLUDE_BU));
}

// ================= FILTERING =================
// state.site disimpan sebagai "LOCATION::BU" (bukan cuma nama lokasi), karena
// beberapa site (Denpasar, Sawojajar) dipakai oleh HCI maupun AHI sekaligus.
function filteredRecords(){
  const rows = RECORDS.filter(r=>{
    if(r.dt < state.start || r.dt > state.end) return false;
    if(state.site){
      const [loc,bu] = state.site.split('::');
      return r.loc === loc && r.bu === bu;
    }
    if(state.hub !== 'ALL'){ return r.bu === state.hub; }
    return true;
  });
  return applyExclude(rows);
}
function siteLoc(){ return state.site ? state.site.split('::')[0] : null; }

function aggBase(rows){
  let idr=0,h=0; const soken=new Set();
  rows.forEach(r=>{ idr+=r.idr; h+=r.h; soken.add(r.id); });
  return {idr,h,soken:soken.size,rows:rows.length};
}

// Khusus buat "Tren OT Bulanan": selalu tampilkan seluruh periode data
// (tidak ikut filter tanggal/bulan di atas), tapi tetap ikut filter site/hub
// yang dipilih di sidebar/dropdown (termasuk mode exclude Palembang-HCI).
function trendRecords(){
  const rows = RECORDS.filter(r=>{
    if(state.site){
      const [loc,bu] = state.site.split('::');
      return r.loc === loc && r.bu === bu;
    }
    if(state.hub !== 'ALL'){ return r.bu === state.hub; }
    return true;
  });
  return applyExclude(rows);
}

// ================= SIDEBAR BUILD =================
function buildSidebar(){
  const hciLocs = Array.from(locByBu.HCI).sort();
  const ahiLocs = Array.from(locByBu.AHI).sort();

  function rowHtml(loc, bu){
    const meta = LOC_META[loc] || {short:loc};
    const dot = bu==='HCI' ? 'var(--hci)' : 'var(--ahi)';
    return `<div class="hub-item" data-site="${loc}" data-bu="${bu}">
      <span class="hl"><span class="dotsm" style="background:${dot}"></span><span class="nm">${meta.short}</span></span>
    </div>`;
  }
  document.getElementById('bodyHCI').innerHTML = hciLocs.map(l=>rowHtml(l,'HCI')).join('');
  document.getElementById('bodyAHI').innerHTML = ahiLocs.map(l=>rowHtml(l,'AHI')).join('');

  // hub select dropdown
  const sel = document.getElementById('huSel');
  const opts = ['<option value="ALL">All Hub</option>', '<option value="ALL_EX_PLB">All Hub (Exclude Palembang-HCI)</option>', '<option value="HCI">Hub HCI (Semua Site)</option>', '<option value="HCI_EX_PLB">Hub HCI (Exclude Palembang)</option>', '<option value="AHI">Hub AHI (Semua Site)</option>'];
  hciLocs.forEach(l=> opts.push(`<option value="loc:${l}::HCI">${(LOC_META[l]||{}).short||l} (HCI)</option>`));
  ahiLocs.forEach(l=> opts.push(`<option value="loc:${l}::AHI">${(LOC_META[l]||{}).short||l} (AHI)</option>`));
  sel.innerHTML = opts.join('');

  // klik site individual -> filter ke site itu (loc + BU spesifik, karena ada
  // nama site yang dipakai 2 BU sekaligus, misal Denpasar & Sawojajar)
  document.querySelectorAll('.hub-item[data-site]').forEach(el=>{
    el.addEventListener('click', ()=>{
      state.site = el.dataset.site + '::' + el.dataset.bu; state.hub = 'ALL'; state.excludePalembangHci = false;
      sel.value = 'loc:' + state.site;
      setActiveSite();
      renderAll();
    });
  });

  // klik "All Hub" -> reset semua filter hub/site
  document.getElementById('allHubBtn').addEventListener('click', ()=>{
    state.site=null; state.hub='ALL'; state.excludePalembangHci=false; sel.value='ALL'; setActiveSite(); renderAll();
  });

  // "All Hub (Exclude Palembang-HCI)" -> semua site & BU, tapi site
  // "DC HUB PALEMBANG" khusus BU HCI dibuang dari seluruh perhitungan
  document.getElementById('allHubExPlbBtn').addEventListener('click', ()=>{
    state.site=null; state.hub='ALL'; state.excludePalembangHci=true; sel.value='ALL_EX_PLB'; setActiveSite(); renderAll();
  });

  // "Hub HCI Exclude Palembang-HCI" -> sama seperti klik HUB HCI biasa,
  // tapi site "DC HUB PALEMBANG" (HCI) dibuang dari perhitungan
  document.getElementById('hciExPlbBtn').addEventListener('click', ()=>{
    state.site=null; state.hub='HCI'; state.excludePalembangHci=true; sel.value='HCI_EX_PLB'; setActiveSite(); renderAll();
  });

  // klik label "HUB HCI" / "HUB AHI" -> filter semua site dalam BU itu sekaligus
  document.querySelectorAll('.grp-filter').forEach(el=>{
    el.addEventListener('click', ()=>{
      state.hub = el.dataset.hub; state.site = null; state.excludePalembangHci = false;
      sel.value = el.dataset.hub;
      setActiveSite();
      renderAll();
    });
  });

  // klik chevron -> cuma expand/collapse, gak filter apa-apa
  document.querySelectorAll('.grp-toggle').forEach(el=>{
    el.addEventListener('click', (e)=>{
      e.stopPropagation();
      const grp = el.dataset.grpToggle;
      document.querySelector(`.group-head[data-grp="${grp}"]`).classList.toggle('open');
      document.getElementById('body'+grp).classList.toggle('open');
    });
  });
}

function setActiveSite(){
  document.querySelectorAll('.hub-item').forEach(e=>e.classList.remove('active'));
  document.querySelectorAll('.group-head').forEach(e=>e.classList.remove('selected'));

  if(state.excludePalembangHci){
    if(state.hub==='ALL') document.getElementById('allHubExPlbBtn').classList.add('active');
    else if(state.hub==='HCI') document.getElementById('hciExPlbBtn').classList.add('active');
    return;
  }
  if(state.site){
    const [loc,bu] = state.site.split('::');
    document.querySelectorAll(`.hub-item[data-site="${loc}"][data-bu="${bu}"]`).forEach(e=>e.classList.add('active'));
  } else if(state.hub === 'HCI' || state.hub === 'AHI'){
    document.querySelector(`.group-head[data-grp="${state.hub}"]`).classList.add('selected');
  } else {
    document.getElementById('allHubBtn').classList.add('active');
  }
}

// ================= NAV =================
document.querySelectorAll('.nav-item[data-view]').forEach(el=>{
  el.addEventListener('click', ()=>{
    document.querySelectorAll('.nav-item[data-view]').forEach(x=>x.classList.remove('active'));
    el.classList.add('active');
    state.view = el.dataset.view;
    document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
    document.getElementById('view-'+state.view).classList.add('active');
    const titles = {overview:'Overview', mpp:'Review MPP', insight:'Insight'};
    document.getElementById('viewTitle').textContent = titles[state.view];
    renderAll();
  });
});

// ================= TOP FILTER BAR =================
const dateStartEl = document.getElementById('dateStart');
const dateEndEl = document.getElementById('dateEnd');
dateStartEl.value = DATA_MIN; dateEndEl.value = DATA_MAX;
dateStartEl.min = DATA_MIN; dateStartEl.max = DATA_MAX;
dateEndEl.min = DATA_MIN; dateEndEl.max = DATA_MAX;

const monthSel = document.getElementById('monthSel');
const _maxMonth = parseInt(DATA_MAX.slice(5,7), 10); // otomatis ngikutin bulan terakhir yang ada di data
const _monthsAvail = Array.from({length:_maxMonth}, (_,i)=> i+1);
monthSel.innerHTML = '<option value="ALL">Semua Bulan</option>' + _monthsAvail.map(m=>`<option value="${m}">${MONTH_NAMES[m-1]}</option>`).join('');

document.getElementById('applyBtn').addEventListener('click', ()=>{
  state.start = dateStartEl.value || DATA_MIN;
  state.end = dateEndEl.value || DATA_MAX;
  renderAll();
});

monthSel.addEventListener('change', ()=>{
  if(monthSel.value==='ALL'){ state.start=DATA_MIN; state.end=DATA_MAX; }
  else{
    const m = parseInt(monthSel.value);
    const y = document.getElementById('yearSel').value;
    const last = new Date(y, m, 0).getDate();
    state.start = `${y}-${String(m).padStart(2,'0')}-01`;
    state.end = `${y}-${String(m).padStart(2,'0')}-${String(last).padStart(2,'0')}`;
  }
  dateStartEl.value = state.start; dateEndEl.value = state.end;
  renderAll();
});

document.getElementById('fullMonthBtn').addEventListener('click', ()=>{
  state.start = DATA_MIN; state.end = DATA_MAX;
  monthSel.value='ALL';
  dateStartEl.value = DATA_MIN; dateEndEl.value = DATA_MAX;
  renderAll();
});

document.getElementById('huSel').addEventListener('change', (e)=>{
  const v = e.target.value;
  if(v==='ALL'){ state.hub='ALL'; state.site=null; state.excludePalembangHci=false; }
  else if(v==='ALL_EX_PLB'){ state.hub='ALL'; state.site=null; state.excludePalembangHci=true; }
  else if(v==='HCI_EX_PLB'){ state.hub='HCI'; state.site=null; state.excludePalembangHci=true; }
  else if(v==='HCI' || v==='AHI'){ state.hub=v; state.site=null; state.excludePalembangHci=false; }
  else if(v.startsWith('loc:')){ state.site = v.slice(4); state.hub='ALL'; state.excludePalembangHci=false; } // v.slice(4) sudah format "LOC::BU"
  setActiveSite();
  renderAll();
});

document.getElementById('refreshBtn').addEventListener('click', ()=>{
  state.start=DATA_MIN; state.end=DATA_MAX; state.hub='ALL'; state.site=null; state.excludePalembangHci=false;
  dateStartEl.value=DATA_MIN; dateEndEl.value=DATA_MAX; monthSel.value='ALL'; document.getElementById('huSel').value='ALL';
  setActiveSite();
  document.getElementById('updTime').textContent = 'Data s.d.: ' + DATA_MAX + ' (dimuat ' + new Date().toLocaleString('id-ID', {day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}) + ')';
  renderAll();
});
document.getElementById('updTime').textContent = 'Data s.d.: ' + DATA_MAX + ' (dimuat ' + new Date().toLocaleString('id-ID', {day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}) + ')';

// ================= MAP =================
let map, svgOv, labelOv, markers=[], mapLayer;
function initMap(){
  map = L.map('map', {zoomControl:true, scrollWheelZoom:false}).setView([-3.5, 112], 5);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap &copy; CARTO', maxZoom: 12
  }).addTo(map);
  svgOv = document.getElementById('svgOverlay');
  labelOv = document.getElementById('labelOverlay');
  map.on('move zoom', drawLines);
  map.on('moveend zoomend', drawLines);
}

function siteAgg(rows){
  rows = rows || filteredRecords();
  const m = {}; // key = loc|bu
  rows.forEach(r=>{
    const k = r.loc+'|'+r.bu;
    if(!m[k]) m[k] = {loc:r.loc, bu:r.bu, idr:0, h:0, soken:new Set(), rows:0};
    m[k].idr += r.idr; m[k].h += r.h; m[k].soken.add(r.id); m[k].rows++;
  });
  return Object.values(m).map(s=>({...s, soken:s.soken.size})).sort((a,b)=>b.idr-a.idr);
}

// Khusus chart "Top 10 Site": selalu bandingkan 10 site teratas se-Indonesia
// (ikut filter tanggal, tapi TIDAK ikut filter site/hub yang lagi dipilih di
// sidebar), supaya site yang dipilih tetap kelihatan posisinya vs yang lain.
// Tetap ikut mode exclude Palembang-HCI kalau lagi aktif.
function topSiteRecords(){
  const rows = RECORDS.filter(r => r.dt >= state.start && r.dt <= state.end);
  return applyExclude(rows);
}

// ===== Helper period-sebelumnya (dipakai buat growth % di "Top 10 Site") =====
// Geser sebuah tanggal 'YYYY-MM-DD' mundur/maju sejumlah bulan kalender.
// Kalau tanggal asalnya "tanggal akhir bulan" (misal 30 Sep) dan bulan
// tujuannya lebih panjang (Agustus 31 hari), day di-clamp ke tanggal
// terakhir bulan tujuan (jadi 30, bukan ngelewatin ke 1 Sep).
function shiftMonth(dateStr, delta){
  const d = new Date(dateStr+'T00:00:00');
  const target = new Date(d.getFullYear(), d.getMonth()+delta, 1);
  const lastDayTarget = new Date(target.getFullYear(), target.getMonth()+1, 0).getDate();
  const day = Math.min(d.getDate(), lastDayTarget);
  return `${target.getFullYear()}-${String(target.getMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
function lastDayOfMonthStr(dateStr){
  const d = new Date(dateStr+'T00:00:00');
  const last = new Date(d.getFullYear(), d.getMonth()+1, 0).getDate();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(last).padStart(2,'0')}`;
}
// Filter tanggal lagi pas 1 bulan kalender penuh? (start = tgl 1, end = tgl terakhir bulan itu)
function isFullMonthRange(startStr, endStr){
  const d1 = new Date(startStr+'T00:00:00');
  if(d1.getDate() !== 1) return false;
  return endStr === lastDayOfMonthStr(startStr);
}
// Hitung rentang periode sebelumnya, mengikuti 2 aturan:
// - Filter 1 bulan penuh -> dibandingkan ke 1 bulan kalender penuh sebelumnya.
// - Filter sebagian bulan (atau custom range apa pun) -> digeser mundur persis
//   1 bulan kalender di kedua ujungnya, supaya jumlah hari yang dibandingkan tetap sama.
function previousPeriodRange(){
  if(isFullMonthRange(state.start, state.end)){
    const prevStart = shiftMonth(state.start, -1); // tgl 1, aman dari isu clamping
    return { start: prevStart, end: lastDayOfMonthStr(prevStart), isFullMonth:true };
  }
  return { start: shiftMonth(state.start,-1), end: shiftMonth(state.end,-1), isFullMonth:false };
}
// Label buat ditaruh di subtitle panel, pakai singkatan bulan dashboard (Agu, dst).
function fmtPeriodLabel(prev){
  const sd = new Date(prev.start+'T00:00:00'), ed = new Date(prev.end+'T00:00:00');
  const monYear = m => MONTH_SHORT[m.getMonth()] + ' ' + m.getFullYear();
  if(prev.isFullMonth) return monYear(sd);
  if(sd.getMonth()===ed.getMonth() && sd.getFullYear()===ed.getFullYear()){
    if(sd.getDate()===ed.getDate()) return sd.getDate() + ' ' + monYear(sd);
    return sd.getDate() + '-' + ed.getDate() + ' ' + monYear(sd);
  }
  // custom range yang nyebrang 2 bulan berbeda
  return sd.getDate()+' '+monYear(sd) + ' - ' + ed.getDate()+' '+monYear(ed);
}

function IDRk(n){
  if(n>=1e6) return 'Rp ' + (n/1e6).toLocaleString('id-ID', {maximumFractionDigits:1}) + ' Jt';
  if(n>=1e3) return 'Rp ' + (n/1e3).toLocaleString('id-ID', {maximumFractionDigits:0}) + ' Rb';
  return IDR(n);
}

function drawLines(){
  if(!svgOv || !markers.length) return;
  const rect = document.querySelector('.map-wrap').getBoundingClientRect();
  svgOv.setAttribute('width', rect.width); svgOv.setAttribute('height', rect.height);
  let html = `<defs>
    <marker id="arrowHci" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="${getComputedStyle(document.documentElement).getPropertyValue('--hci').trim()}"/></marker>
    <marker id="arrowAhi" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="${getComputedStyle(document.documentElement).getPropertyValue('--ahi').trim()}"/></marker>
  </defs>`;
  markers.forEach(mk=>{
    const p = map.latLngToContainerPoint(mk.latlng);
    const lp = mk.labelPoint;
    const arrowId = mk.bu==='HCI' ? 'arrowHci' : 'arrowAhi';
    html += `<line x1="${lp.x}" y1="${lp.y}" x2="${p.x}" y2="${p.y}" stroke="${mk.color}" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.85" marker-end="url(#${arrowId})"/>`;
    html += `<circle cx="${p.x}" cy="${p.y}" r="4" fill="${mk.color}" stroke="#fff" stroke-width="1.5"/>`;
  });
  svgOv.innerHTML = html;
}

function renderMap(){
  if(!map) initMap();
  markers.forEach(m=>{ if(m.marker) map.removeLayer(m.marker); });
  if(labelOv) labelOv.innerHTML = '';
  markers = [];

  let sites = siteAgg();
  if(state.site){
    const [loc,bu] = state.site.split('::');
    sites = sites.filter(s=>s.loc===loc && s.bu===bu);
  }
  sites = sites.slice(0, 14);

  document.getElementById('mapTitle').textContent = 'Sebaran Site — ' + periodLabel();

  if(sites.length===0){ drawLines(); return; }
  const maxIdr = Math.max(...sites.map(s=>s.idr), 1);

  const leftSites = sites.filter((s)=> (LOC_META[s.loc]||{lng:0}).lng < 108);
  const rightSites = sites.filter((s)=> (LOC_META[s.loc]||{lng:0}).lng >= 108);

  function place(list, side){
    const rect = document.querySelector('.map-wrap').getBoundingClientRect();
    const cardW = 172, margin = 14, gapMin = 52;
    const startY = 58; // turun sedikit biar gak ketiban tombol zoom (+/-) peta
    const gapY = Math.max(gapMin, Math.min(78, (rect.height - startY - 20)/Math.max(list.length,1)));
    list.forEach((s,i)=>{
      const meta = LOC_META[s.loc] || {lat:-2,lng:117, short:s.loc};
      const latlng = L.latLng(meta.lat, meta.lng);
      const color = s.bu==='HCI' ? getComputedStyle(document.documentElement).getPropertyValue('--hci').trim() : getComputedStyle(document.documentElement).getPropertyValue('--ahi').trim();
      const r = 5 + Math.round((s.idr/maxIdr)*9);
      const marker = L.circleMarker(latlng, {radius:r, color:'#fff', weight:1.5, fillColor:color, fillOpacity:0.9}).addTo(map);
      marker.bindPopup(`<b>${meta.short||s.loc}</b><br>${s.bu}<br>OT: ${IDR(s.idr)}<br>Jam: ${H1(s.h)}<br>Soken: ${s.soken}`);

      const cardX = side==='L' ? margin : rect.width - margin - cardW;
      const cardY = startY + i*gapY;

      // label sebagai elemen HTML biasa (bukan Leaflet marker) supaya tidak
      // kepotong batas peta & bisa menerima klik dengan andal
      const div = document.createElement('div');
      div.className = 'site-label';
      div.style.left = cardX + 'px';
      div.style.top = cardY + 'px';
      div.style.background = color;
      div.innerHTML = `<span class="nm">${meta.short||s.loc}</span><small>${IDRk(s.idr)}</small>`;
      div.addEventListener('click', ()=>{
        state.site = s.loc + '::' + s.bu; state.hub = 'ALL'; state.excludePalembangHci = false;
        document.getElementById('huSel').value = 'loc:' + state.site;
        setActiveSite();
        renderAll();
        // ambil ulang marker terbaru (yang lama jadi stale setelah renderMap render ulang)
        setTimeout(()=>{ if(markers[0]) markers[0].marker.openPopup(); }, 100);
      });
      labelOv.appendChild(div);

      const labelPoint = L.point(cardX + (side==='L'? cardW : 0), cardY + 20);
      markers.push({marker, labelEl:div, latlng, labelPoint, color, side, bu:s.bu});
    });
  }
  place(leftSites,'L');
  place(rightSites,'R');
  setTimeout(()=>{ map.invalidateSize(); drawLines(); }, 60);
}

function periodLabel(){
  if(state.start===DATA_MIN && state.end===DATA_MAX) return 'Semua Periode';
  return state.start + ' s/d ' + state.end;
}

// ================= CHARTS =================
const charts = {};
function upsertChart(id, cfg){
  if(charts[id]) charts[id].destroy();
  charts[id] = new Chart(document.getElementById(id), cfg);
}

function renderKPI(){
  const rows = filteredRecords();
  const a = aggBase(rows);
  document.getElementById('kpiIdr').textContent = IDR(a.idr);
  document.getElementById('kpiSoken').textContent = NUM(a.soken);
  document.getElementById('kpiHour').textContent = H1(a.h)+' jam';
  document.getElementById('kpiAvg').textContent = a.soken? IDR(a.idr/a.soken) : IDR(0);
  document.getElementById('kpiIdrSub').textContent = periodLabel() + (state.excludePalembangHci ? ' · Exclude Palembang-HCI' : '');
  document.getElementById('kpiSokenSub').textContent = 'dari '+NUM(new Set(RECORDS.map(r=>r.id)).size)+' total karyawan';
  document.getElementById('kpiHourSub').textContent = a.rows + ' baris transaksi OT';
  document.getElementById('kpiAvgSub').textContent = 'rata-rata per karyawan';
}

// Mapping tanggal -> "bulan periode cut off 16-15" (dipakai "Tren OT Bulanan
// by Periode Cut Off"). Aturan: tanggal 1-15 masuk ke periode bulan itu
// sendiri (berakhir tgl 15), tanggal 16-akhir bulan masuk ke periode bulan
// BERIKUTNYA (karena periode 16-15 "ditutup"/di-label pakai bulan akhirnya).
// Contoh: 20 Sep -> key '2026-10' (periode 16 Sep s.d. 15 Okt)
//         10 Sep -> key '2026-09' (periode 16 Agu s.d. 15 Sep)
// Desember nyebrang tahun ditangani otomatis lewat objek Date.
function cutoffMonthKey(dateStr){
  const d = new Date(dateStr+'T00:00:00');
  let y = d.getFullYear(), m = d.getMonth(); // m: 0-based
  if(d.getDate() >= 16){
    m += 1;
    if(m > 11){ m = 0; y += 1; }
  }
  return `${y}-${String(m+1).padStart(2,'0')}`;
}

// Duplikat renderTrend(), bedanya cuma cara grouping bulan: pakai periode cut
// off 16-15 (cutoffMonthKey) bukan kalender biasa (tgl 1 s.d. akhir bulan).
// Sama seperti renderTrend(): selalu seluruh periode data (trendRecords),
// tidak mengikuti filter tanggal, tapi tetap ikut filter hub/site sidebar.
// Periode cut off di ujung awal/akhir data yang datanya belum lengkap (misal
// data baru mulai pertengahan bulan) tetap ditampilkan apa adanya (partial),
// tidak di-skip.
function renderTrendCutoff(){
  const rows = trendRecords();
  const byMonth = {};
  rows.forEach(r=>{
    const mk = cutoffMonthKey(r.dt);
    if(!byMonth[mk]) byMonth[mk] = {idr:0,h:0};
    byMonth[mk].idr += r.idr; byMonth[mk].h += r.h;
  });
  const keys = Object.keys(byMonth).sort();
  const labels = keys.map(k=> MONTH_SHORT[parseInt(k.slice(5,7))-1] + ' ' + k.slice(0,4));
  upsertChart('chartTrendCutoff', {
    type:'bar',
    data:{ labels, datasets:[
      {type:'bar', label:'Total Hour Paid', data:keys.map(k=>byMonth[k].h), backgroundColor:'#e08b2ecc', borderRadius:6, yAxisID:'y1', order:2,
        datalabels:{
          display:true, anchor:'center', align:'center',
          formatter: v => Math.round(v).toLocaleString('id-ID'),
          font:{size:10.5, weight:'700'}, color:'#ffffff'
        }},
      {type:'line', label:'Total OT (IDR)', data:keys.map(k=>byMonth[k].idr), borderColor:'#3563e9', backgroundColor:'#3563e9', tension:.35, yAxisID:'y', pointRadius:3, pointBackgroundColor:'#3563e9', order:1,
        datalabels:{
          display:true, align:'top', anchor:'end', offset:6,
          formatter: v => fmtJt(v),
          font:{size:10.5, weight:'700'}, color:'#1e3a8a',
          backgroundColor:'rgba(255,255,255,.9)', borderRadius:4, padding:{top:2,bottom:2,left:5,right:5}
        }}
    ]},
    options:{ responsive:true, maintainAspectRatio:false, layout:{padding:{top:14}},
      scales:{ y:{position:'left', ticks:{callback:v=>(v/1e6).toFixed(0)+'Jt'}, grid:{color:'#eef0f6'}, title:{display:true,text:'OT (IDR)',font:{size:10.5}}},
               y1:{position:'right', grid:{display:false}, title:{display:true,text:'Jam',font:{size:10.5}}} },
      plugins:{legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}},
        tooltip:{callbacks:{label:c=> c.dataset.label + ': ' + (c.dataset.label==='Total Hour Paid' ? H1(c.parsed.y)+' jam' : IDR(c.parsed.y)) }} } }
  });
}

function renderTrend(){
  const rows = trendRecords();
  const byMonth = {};
  rows.forEach(r=>{
    const mk = r.dt.slice(0,7);
    if(!byMonth[mk]) byMonth[mk] = {idr:0,h:0};
    byMonth[mk].idr += r.idr; byMonth[mk].h += r.h;
  });
  const keys = Object.keys(byMonth).sort();
  const labels = keys.map(k=> MONTH_SHORT[parseInt(k.slice(5,7))-1] + ' ' + k.slice(0,4));
  upsertChart('chartTrend', {
    type:'bar',
    data:{ labels, datasets:[
      {type:'bar', label:'Total Hour Paid', data:keys.map(k=>byMonth[k].h), backgroundColor:'#e08b2ecc', borderRadius:6, yAxisID:'y1', order:2,
        datalabels:{
          display:true, anchor:'center', align:'center',
          formatter: v => Math.round(v).toLocaleString('id-ID'),
          font:{size:10.5, weight:'700'}, color:'#ffffff'
        }},
      {type:'line', label:'Total OT (IDR)', data:keys.map(k=>byMonth[k].idr), borderColor:'#3563e9', backgroundColor:'#3563e9', tension:.35, yAxisID:'y', pointRadius:3, pointBackgroundColor:'#3563e9', order:1,
        datalabels:{
          display:true, align:'top', anchor:'end', offset:6,
          formatter: v => fmtJt(v),
          font:{size:10.5, weight:'700'}, color:'#1e3a8a',
          backgroundColor:'rgba(255,255,255,.9)', borderRadius:4, padding:{top:2,bottom:2,left:5,right:5}
        }}
    ]},
    options:{ responsive:true, maintainAspectRatio:false, layout:{padding:{top:14}},
      scales:{ y:{position:'left', ticks:{callback:v=>(v/1e6).toFixed(0)+'Jt'}, grid:{color:'#eef0f6'}, title:{display:true,text:'OT (IDR)',font:{size:10.5}}},
               y1:{position:'right', grid:{display:false}, title:{display:true,text:'Jam',font:{size:10.5}}} },
      plugins:{legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}},
        tooltip:{callbacks:{label:c=> c.dataset.label + ': ' + (c.dataset.label==='Total Hour Paid' ? H1(c.parsed.y)+' jam' : IDR(c.parsed.y)) }} } }
  });
}

// Distribusi Jam OT per Driver: basis per-karyawan per-bulan (jumlah semua jam OT
// dia bulan itu, gabung Driver + Asst to Driver), lalu di-bucket ke 5 kategori jam.
// Sama seperti renderTrend(): selalu seluruh periode data (trendRecords, bukan
// filteredRecords), tapi tetap ikut filter hub/site dari sidebar.
// Helper anti-tabrakan label buat chart line trend banyak kategori.
// - Value yang deket baseline (sumbu-x, dekat 0%) DIPAKSA taruh label di ATAS
//   titik, supaya nggak pernah nimpa label bulan (Jan/Feb/dst) di sumbu-x.
// - Sisanya diseimbangkan atas/bawah (bukan sekadar selang-seling rank), dan
//   makin banyak yang numpuk di 1 sisi pada titik bulan yang sama, offset-nya
//   dibikin makin jauh (bertingkat) biar label-nya nggak saling timpa.
function computeLabelPlacement(cats, pctArrays, keys, baseline){
  baseline = baseline == null ? 12 : baseline;
  const placement = cats.map(()=> new Array(keys.length));
  keys.forEach((mk,j)=>{
    const ranked = cats.map((c,i)=> ({i, v:pctArrays[i][j]})).sort((a,b)=> b.v - a.v);
    let topTier = 0, bottomTier = 0;
    ranked.forEach(item=>{
      const align = item.v <= baseline ? 'top' : (topTier <= bottomTier ? 'top' : 'bottom');
      const tier = align==='top' ? topTier++ : bottomTier++;
      placement[item.i][j] = { align, offset: 6 + tier*11 };
    });
  });
  return placement;
}

function renderJamDist(){
  const rows = trendRecords();
  const byMonth = {}; // 'YYYY-MM' -> { employeeId: totalJamBulanItu }
  rows.forEach(r=>{
    const mk = r.dt.slice(0,7);
    if(!byMonth[mk]) byMonth[mk] = {};
    byMonth[mk][r.id] = (byMonth[mk][r.id] || 0) + r.h;
  });
  const keys = Object.keys(byMonth).sort();
  const labels = keys.map(k=> MONTH_SHORT[parseInt(k.slice(5,7))-1]);

  // Kategori pakai jam yang sudah DIBULATKAN (Math.round: 8.999->9, 8.50->9,
  // 8.49->8), baru dicocokkan ke rentang kategori berbasis bilangan bulat.
  const cats = [
    {label:'1-10j',  test:rh=> rh<=10,           color:'#3563e9'},
    {label:'11-20j', test:rh=> rh>=11 && rh<=20, color:'#0f9d8c'},
    {label:'21-40j', test:rh=> rh>=21 && rh<=40, color:'#e08b2e'},
    {label:'41-72j', test:rh=> rh>=41 && rh<=72, color:'#7b4fd6'},
    {label:'>72j',   test:rh=> rh>72,            color:'#8c2f2f'}
  ];

  const pct = cats.map(()=> []);
  keys.forEach(mk=>{
    const totalsPerDriver = Object.values(byMonth[mk]).map(Math.round);
    const totalDrivers = totalsPerDriver.length;
    cats.forEach((c,i)=>{
      const cnt = totalsPerDriver.filter(c.test).length;
      pct[i].push(totalDrivers ? +(cnt/totalDrivers*100).toFixed(1) : 0);
    });
  });

  const placement = computeLabelPlacement(cats, pct, keys);

  upsertChart('chartJamDist', {
    type:'line',
    data:{ labels, datasets: cats.map((c,i)=>({
      label:c.label, data:pct[i],
      borderColor:c.color, backgroundColor:c.color,
      borderWidth:2, tension:.35, pointRadius:4, pointBackgroundColor:c.color,
      datalabels:{
        display:true,
        align: ctx=> placement[i][ctx.dataIndex].align,
        anchor: ctx=> placement[i][ctx.dataIndex].align,
        offset: ctx=> placement[i][ctx.dataIndex].offset,
        formatter:v=> v.toFixed(1)+'%',
        font:{size:9.5, weight:'700'}, color:c.color,
        backgroundColor:'rgba(255,255,255,.92)', borderRadius:4, padding:{top:1,bottom:1,left:4,right:4}
      }
    })) },
    options:{ responsive:true, maintainAspectRatio:false, layout:{padding:{top:26, bottom:4}},
      scales:{ y:{ ticks:{callback:v=>v+'%'}, grid:{color:'#eef0f6'}, title:{display:true,text:'% Driver Aktif',font:{size:10.5}} } },
      plugins:{ legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}},
        tooltip:{callbacks:{label:c=> c.dataset.label + ': ' + c.parsed.y + '%'}} } }
  });
}

// Duplikat renderJamDist(), bedanya cuma grouping bulannya pakai periode cut
// off 16-15 (cutoffMonthKey) bukan kalender biasa. Kategori, aturan
// pembulatan (Math.round), dan anti-collision label persis sama.
function renderJamDistCutoff(){
  const rows = trendRecords();
  const byMonth = {}; // 'YYYY-MM' (periode cut off) -> { employeeId: totalJamPeriodeItu }
  rows.forEach(r=>{
    const mk = cutoffMonthKey(r.dt);
    if(!byMonth[mk]) byMonth[mk] = {};
    byMonth[mk][r.id] = (byMonth[mk][r.id] || 0) + r.h;
  });
  const keys = Object.keys(byMonth).sort();
  const labels = keys.map(k=> MONTH_SHORT[parseInt(k.slice(5,7))-1]);

  const cats = [
    {label:'1-10j',  test:rh=> rh<=10,           color:'#3563e9'},
    {label:'11-20j', test:rh=> rh>=11 && rh<=20, color:'#0f9d8c'},
    {label:'21-40j', test:rh=> rh>=21 && rh<=40, color:'#e08b2e'},
    {label:'41-72j', test:rh=> rh>=41 && rh<=72, color:'#7b4fd6'},
    {label:'>72j',   test:rh=> rh>72,            color:'#8c2f2f'}
  ];

  const pct = cats.map(()=> []);
  keys.forEach(mk=>{
    const totalsPerDriver = Object.values(byMonth[mk]).map(Math.round);
    const totalDrivers = totalsPerDriver.length;
    cats.forEach((c,i)=>{
      const cnt = totalsPerDriver.filter(c.test).length;
      pct[i].push(totalDrivers ? +(cnt/totalDrivers*100).toFixed(1) : 0);
    });
  });

  const placement = computeLabelPlacement(cats, pct, keys);

  upsertChart('chartJamDistCutoff', {
    type:'line',
    data:{ labels, datasets: cats.map((c,i)=>({
      label:c.label, data:pct[i],
      borderColor:c.color, backgroundColor:c.color,
      borderWidth:2, tension:.35, pointRadius:4, pointBackgroundColor:c.color,
      datalabels:{
        display:true,
        align: ctx=> placement[i][ctx.dataIndex].align,
        anchor: ctx=> placement[i][ctx.dataIndex].align,
        offset: ctx=> placement[i][ctx.dataIndex].offset,
        formatter:v=> v.toFixed(1)+'%',
        font:{size:9.5, weight:'700'}, color:c.color,
        backgroundColor:'rgba(255,255,255,.92)', borderRadius:4, padding:{top:1,bottom:1,left:4,right:4}
      }
    })) },
    options:{ responsive:true, maintainAspectRatio:false, layout:{padding:{top:26, bottom:4}},
      scales:{ y:{ ticks:{callback:v=>v+'%'}, grid:{color:'#eef0f6'}, title:{display:true,text:'% Driver Aktif',font:{size:10.5}} } },
      plugins:{ legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}},
        tooltip:{callbacks:{label:c=> c.dataset.label + ': ' + c.parsed.y + '%'}} } }
  });
}

// Distribusi Jam KERJA (bukan OT) per Driver — termasuk Asst Driver juga.
// Basis: rata-rata durasi kerja per hari (Actual Out - Actual In) per
// karyawan per bulan, dibulatkan (Math.round) ke jam bulat, lalu di-bucket.
// Karyawan yang bulan itu sama sekali tidak punya jam Actual In/Out valid
// tidak ikut dihitung (tidak bisa dikategorikan).
function renderJamKerjaDist(){
  const rows = trendRecords();
  const byMonth = {}; // 'YYYY-MM' -> { employeeId: {durSum(menit), durCnt(hari)} }
  rows.forEach(r=>{
    if(r.ai == null || r.ao == null) return;
    let dur = r.ao - r.ai; if(dur < 0) dur += 1440; // lewat tengah malam
    const mk = r.dt.slice(0,7);
    if(!byMonth[mk]) byMonth[mk] = {};
    if(!byMonth[mk][r.id]) byMonth[mk][r.id] = { durSum:0, durCnt:0 };
    byMonth[mk][r.id].durSum += dur;
    byMonth[mk][r.id].durCnt += 1;
  });
  const keys = Object.keys(byMonth).sort();
  const labels = keys.map(k=> MONTH_SHORT[parseInt(k.slice(5,7))-1]);

  const cats = [
    {label:'1-8j',   test:rh=> rh<=8,            color:'#3563e9'},
    {label:'9-10j',  test:rh=> rh===9 || rh===10, color:'#0f9d8c'},
    {label:'11-12j', test:rh=> rh===11 || rh===12,color:'#e08b2e'},
    {label:'>12j',   test:rh=> rh>12,             color:'#8c2f2f'}
  ];

  const pct = cats.map(()=> []);
  keys.forEach(mk=>{
    const roundedPerDriver = Object.values(byMonth[mk])
      .filter(o=> o.durCnt>0)
      .map(o=> Math.round((o.durSum/o.durCnt)/60));
    const totalDrivers = roundedPerDriver.length;
    cats.forEach((c,i)=>{
      const cnt = roundedPerDriver.filter(c.test).length;
      pct[i].push(totalDrivers ? +(cnt/totalDrivers*100).toFixed(1) : 0);
    });
  });

  const placement = computeLabelPlacement(cats, pct, keys);

  upsertChart('chartJamKerjaDist', {
    type:'line',
    data:{ labels, datasets: cats.map((c,i)=>({
      label:c.label, data:pct[i],
      borderColor:c.color, backgroundColor:c.color,
      borderWidth:2, tension:.35, pointRadius:4, pointBackgroundColor:c.color,
      datalabels:{
        display:true,
        align: ctx=> placement[i][ctx.dataIndex].align,
        anchor: ctx=> placement[i][ctx.dataIndex].align,
        offset: ctx=> placement[i][ctx.dataIndex].offset,
        formatter:v=> v.toFixed(1)+'%',
        font:{size:9.5, weight:'700'}, color:c.color,
        backgroundColor:'rgba(255,255,255,.92)', borderRadius:4, padding:{top:1,bottom:1,left:4,right:4}
      }
    })) },
    options:{ responsive:true, maintainAspectRatio:false, layout:{padding:{top:26, bottom:4}},
      scales:{ y:{ ticks:{callback:v=>v+'%'}, grid:{color:'#eef0f6'}, title:{display:true,text:'% Driver Aktif',font:{size:10.5}} } },
      plugins:{ legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}},
        tooltip:{callbacks:{label:c=> c.dataset.label + ': ' + c.parsed.y + '%'}} } }
  });
}

// Duplikat renderJamKerjaDist(), bedanya cuma grouping bulannya pakai periode
// cut off 16-15 (cutoffMonthKey) bukan kalender biasa. Logic durasi kerja
// (Actual Out - Actual In, lewat tengah malam, skip yang ai/ao null) dan
// kategori persis sama.
function renderJamKerjaDistCutoff(){
  const rows = trendRecords();
  const byMonth = {}; // 'YYYY-MM' (periode cut off) -> { employeeId: {durSum(menit), durCnt(hari)} }
  rows.forEach(r=>{
    if(r.ai == null || r.ao == null) return;
    let dur = r.ao - r.ai; if(dur < 0) dur += 1440; // lewat tengah malam
    const mk = cutoffMonthKey(r.dt);
    if(!byMonth[mk]) byMonth[mk] = {};
    if(!byMonth[mk][r.id]) byMonth[mk][r.id] = { durSum:0, durCnt:0 };
    byMonth[mk][r.id].durSum += dur;
    byMonth[mk][r.id].durCnt += 1;
  });
  const keys = Object.keys(byMonth).sort();
  const labels = keys.map(k=> MONTH_SHORT[parseInt(k.slice(5,7))-1]);

  const cats = [
    {label:'1-8j',   test:rh=> rh<=8,            color:'#3563e9'},
    {label:'9-10j',  test:rh=> rh===9 || rh===10, color:'#0f9d8c'},
    {label:'11-12j', test:rh=> rh===11 || rh===12,color:'#e08b2e'},
    {label:'>12j',   test:rh=> rh>12,             color:'#8c2f2f'}
  ];

  const pct = cats.map(()=> []);
  keys.forEach(mk=>{
    const roundedPerDriver = Object.values(byMonth[mk])
      .filter(o=> o.durCnt>0)
      .map(o=> Math.round((o.durSum/o.durCnt)/60));
    const totalDrivers = roundedPerDriver.length;
    cats.forEach((c,i)=>{
      const cnt = roundedPerDriver.filter(c.test).length;
      pct[i].push(totalDrivers ? +(cnt/totalDrivers*100).toFixed(1) : 0);
    });
  });

  const placement = computeLabelPlacement(cats, pct, keys);

  upsertChart('chartJamKerjaDistCutoff', {
    type:'line',
    data:{ labels, datasets: cats.map((c,i)=>({
      label:c.label, data:pct[i],
      borderColor:c.color, backgroundColor:c.color,
      borderWidth:2, tension:.35, pointRadius:4, pointBackgroundColor:c.color,
      datalabels:{
        display:true,
        align: ctx=> placement[i][ctx.dataIndex].align,
        anchor: ctx=> placement[i][ctx.dataIndex].align,
        offset: ctx=> placement[i][ctx.dataIndex].offset,
        formatter:v=> v.toFixed(1)+'%',
        font:{size:9.5, weight:'700'}, color:c.color,
        backgroundColor:'rgba(255,255,255,.92)', borderRadius:4, padding:{top:1,bottom:1,left:4,right:4}
      }
    })) },
    options:{ responsive:true, maintainAspectRatio:false, layout:{padding:{top:26, bottom:4}},
      scales:{ y:{ ticks:{callback:v=>v+'%'}, grid:{color:'#eef0f6'}, title:{display:true,text:'% Driver Aktif',font:{size:10.5}} } },
      plugins:{ legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}},
        tooltip:{callbacks:{label:c=> c.dataset.label + ': ' + c.parsed.y + '%'}} } }
  });
}

// Total OT (IDR) per site di PERIODE SEBELUMNYA (lihat previousPeriodRange()),
// dihitung dengan aturan yang sama kayak topSiteRecords() (ikut tanggal, abai
// filter site/hub sidebar, tetap ikut mode exclude Palembang-HCI).
function prevPeriodIdrMap(){
  const prev = previousPeriodRange();
  const rows = applyExclude(RECORDS.filter(r => r.dt >= prev.start && r.dt <= prev.end));
  const m = {};
  rows.forEach(r=>{ const k = r.loc+'|'+r.bu; m[k] = (m[k]||0) + r.idr; });
  return { map:m, prev };
}

function renderTopSite(){
  const sites = siteAgg(topSiteRecords()).slice(0,10);
  const { map: prevIdrMap, prev } = prevPeriodIdrMap();

  // growth% per site, dibandingkan ke site YANG SAMA di periode sebelumnya.
  // Kalau periode sebelumnya 0 (site baru / belum ada OT sama sekali), %
  // nggak bisa dihitung (bagi nol) -> ditulis "Before 0".
  // Warna: hijau kalau growth turun (-, cost makin kecil = bagus), merah
  // kalau naik (+, cost makin besar), abu-abu netral buat "Before 0" /
  // growth persis 0%.
  const GROWTH_DOWN = '#15803d', GROWTH_UP = '#dc2626', GROWTH_FLAT = '#6b7280';
  const growthInfo = (s) => {
    const prevIdr = prevIdrMap[s.loc+'|'+s.bu] || 0;
    if(prevIdr === 0) return { text:'Before 0', color:GROWTH_FLAT };
    const pct = Math.round((s.idr - prevIdr) / prevIdr * 100);
    if(pct > 0) return { text:'+'+pct+'%', color:GROWTH_UP };
    if(pct < 0) return { text:pct+'%', color:GROWTH_DOWN };
    return { text:'0%', color:GROWTH_FLAT };
  };
  const growthOf = (s) => growthInfo(s).text; // dipakai di tooltip (teks polos)

  const noteEl = document.getElementById('topSiteGrowthNote');
  if(noteEl) noteEl.textContent = '— growth Vs ' + fmtPeriodLabel(prev);

  // tandai site mana yang lagi kepilih di sidebar/dropdown, biar tetap
  // kelihatan posisinya dibanding 10 besar lainnya (bukan cuma nampilin 1 bar)
  const isSelected = (s) => {
    if(state.site){ const [loc,bu] = state.site.split('::'); return s.loc===loc && s.bu===bu; }
    if(state.hub === 'HCI' || state.hub === 'AHI'){ return s.bu === state.hub; }
    return null; // gak ada filter aktif -> null = semua dianggap "normal"
  };
  const anyFilterActive = state.site || state.hub === 'HCI' || state.hub === 'AHI';

  const colors = sites.map(s=>{
    const base = s.bu==='HCI' ? '#3563e9' : '#e5484d';
    if(!anyFilterActive) return base;
    return isSelected(s) ? base : (s.bu==='HCI' ? '#c7d4f7' : '#f7c9cd'); // di-dim kalau bukan yang dipilih
  });
  const borders = sites.map(s => anyFilterActive && isSelected(s) ? '#0f172a' : 'transparent');

  upsertChart('chartTopSite', {
    type:'bar',
    data:{ labels: sites.map(s=>(LOC_META[s.loc]||{}).short||s.loc),
      datasets:[{ data: sites.map(s=>s.idr), backgroundColor: colors, borderColor: borders, borderWidth:2, borderRadius:6,
        datalabels:{
          display:true, anchor:'end', align:'end', clamp:true,
          // 1 label, 2 baris via formatter array (biar auto-stack rapi, gak numpuk).
          // CATATAN: chartjs-plugin-datalabels TIDAK benar-benar mendukung warna
          // berbeda per baris walau formatter-nya array — ctx.fillStyle cuma bisa
          // 1 string per label, kalau dikasih array browser diam-diam membuang
          // nilainya dan makai warna terakhir yang valid (makanya sebelumnya warna
          // keliatan acak/selang-seling). Jadi seluruh label (nilai + growth)
          // diwarnai 1 warna yang sama sesuai arah growth-nya.
          formatter: (v, ctx) => [fmtJt(v), '(' + growthInfo(sites[ctx.dataIndex]).text + ')'],
          font:(ctx)=>{
            const w = anyFilterActive && isSelected(sites[ctx.dataIndex]) ? '800':'700';
            return [{size:10.5, weight:w}, {size:9, weight:'700'}];
          },
          color:(ctx)=>{
            const s = sites[ctx.dataIndex];
            const dimmed = anyFilterActive && !isSelected(s);
            return dimmed ? '#9aa5bf' : growthInfo(s).color;
          }
        } }]},
    options:{ indexAxis:'y', responsive:true, maintainAspectRatio:false, layout:{padding:{right:66}},
      scales:{ x:{ticks:{callback:v=>(v/1e6).toFixed(0)+'Jt'}, grid:{color:'#eef0f6'}},
               y:{grid:{display:false}, ticks:{ font:(ctx)=>({ weight: anyFilterActive && isSelected(sites[ctx.index]) ? '800':'400' }) }} },
      plugins:{legend:{display:false}, tooltip:{callbacks:{
        label:c=> IDR(c.parsed.x) + '  (' + growthOf(sites[c.dataIndex]) + ' Vs ' + fmtPeriodLabel(prev) + ')'
      }}} }
  });
}

function renderSiteTable(){
  const sites = siteAgg();
  const tb = document.getElementById('siteBody');
  tb.innerHTML = sites.map((s,i)=>`<tr>
    <td><span class="rank ${i<3?'top':''}">${i+1}</span></td>
    <td><b>${(LOC_META[s.loc]||{}).short||s.loc}</b></td>
    <td><span class="pill ${s.bu.toLowerCase()}">${s.bu}</span></td>
    <td>${NUM(s.soken)}</td>
    <td>${NUM(s.rows)}</td>
    <td>${H1(s.h)}</td>
    <td>${IDR(s.idr)}</td>
    <td>${IDR(s.soken? s.idr/s.soken:0)}</td>
  </tr>`).join('');
}

// ---- MPP view ----
let mppPage = 0, mppPageSize = 12, mppSort = {k:'idr', dir:-1}, mppFilterText='';
function sokenAgg(){
  const rows = filteredRecords();
  const m = {};
  rows.forEach(r=>{
    if(!m[r.id]) m[r.id] = {id:r.id, nm:r.nm, jt:r.jt, bu:new Set(), hubs:new Set(), days:new Set(), h:0, idr:0};
    const e = m[r.id];
    e.bu.add(r.bu); e.hubs.add((LOC_META[r.loc]||{}).short||r.loc); e.days.add(r.dt); e.h+=r.h; e.idr+=r.idr;
  });
  return Object.values(m).map(e=>({...e, bu:Array.from(e.bu).join('/'), hubs:Array.from(e.hubs).join(', '), days:e.days.size}));
}

function renderMppStats(){
  const s = sokenAgg();
  document.getElementById('mppSoken').textContent = NUM(s.length);
  document.getElementById('mppAvgDays').textContent = s.length? (s.reduce((a,e)=>a+e.days,0)/s.length).toFixed(1) : '0';
  document.getElementById('mppAvgHour').textContent = s.length? H1(s.reduce((a,e)=>a+e.h,0)/s.length) : '0';
}

function renderJobTitleChart(){
  const rows = filteredRecords();
  const soken = sokenAgg();
  const d = soken.filter(s=>s.jt==='D').length, a = soken.filter(s=>s.jt==='A').length;
  const total = d + a;
  upsertChart('chartJobTitle', {
    type:'doughnut',
    data:{ labels:['Driver','Asst to Driver'], datasets:[{data:[d,a], backgroundColor:['#3563e9','#7b4fd6'], borderWidth:0,
      datalabels:{
        display:(ctx)=> ctx.dataset.data[ctx.dataIndex] > 0,
        formatter:(v)=> total ? [String(v), `(${Math.round(v/total*100)}%)`] : [String(v)],
        color:'#fff', font:{size:12, weight:'700'}, textAlign:'center'
      } }]},
    options:{ responsive:true, maintainAspectRatio:false, cutout:'68%',
      plugins:{legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}}} }
  });
}

function renderTopSoken(){
  const soken = sokenAgg().sort((a,b)=>b.idr-a.idr).slice(0,10);
  upsertChart('chartTopSoken', {
    type:'bar',
    data:{ labels: soken.map(s=>s.nm.length>18? s.nm.slice(0,18)+'…':s.nm),
      datasets:[{data:soken.map(s=>s.idr), backgroundColor:'#0f9d8ccc', borderRadius:6,
        datalabels:{
          display:true, anchor:'end', align:'end', clamp:true,
          formatter: v => fmtRp(v),
          font:{size:10.5, weight:'700'}, color:'#1f2937'
        } }]},
    options:{ indexAxis:'y', responsive:true, maintainAspectRatio:false, layout:{padding:{right:52}},
      scales:{ x:{ticks:{callback:v=>(v/1e6).toFixed(1)+'Jt'}, grid:{color:'#eef0f6'}}, y:{grid:{display:false}} },
      plugins:{legend:{display:false}, tooltip:{callbacks:{label:c=>IDR(c.parsed.x)}}} }
  });
}

function renderMppTable(){
  let soken = sokenAgg();
  if(mppFilterText){
    const q = mppFilterText.toLowerCase();
    soken = soken.filter(s=> s.nm.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
  }
  soken.sort((a,b)=>{
    const k = mppSort.k;
    if(k==='nm'||k==='id'||k==='jt'||k==='bu'||k==='hubs') return mppSort.dir * String(a[k]).localeCompare(String(b[k]));
    return mppSort.dir * ((a[k]||0)-(b[k]||0));
  });
  const totalPages = Math.max(1, Math.ceil(soken.length/mppPageSize));
  mppPage = Math.min(mppPage, totalPages-1);
  const pageRows = soken.slice(mppPage*mppPageSize, mppPage*mppPageSize+mppPageSize);

  document.getElementById('mppBody').innerHTML = pageRows.map((s,i)=>{
    const rank = mppPage*mppPageSize+i+1;
    return `<tr>
      <td><span class="rank ${rank<=3?'top':''}">${rank}</span></td>
      <td>${s.id}</td>
      <td><b>${s.nm}</b></td>
      <td>${s.jt==='D'?'Driver':'Asst to Driver'}</td>
      <td>${s.bu.split('/').map(b=>`<span class="pill ${b.toLowerCase()}">${b}</span>`).join(' ')}</td>
      <td>${s.hubs}</td>
      <td>${s.days}</td>
      <td>${H1(s.h)}</td>
      <td>${IDR(s.idr)}</td>
    </tr>`;
  }).join('');
  document.getElementById('mppPageInfo').textContent = `${soken.length} soken · halaman ${mppPage+1}/${totalPages}`;
  document.getElementById('mppPrev').disabled = mppPage===0;
  document.getElementById('mppNext').disabled = mppPage>=totalPages-1;
}

document.getElementById('mppSearch').addEventListener('input', e=>{ mppFilterText=e.target.value; mppPage=0; renderMppTable(); });
document.getElementById('mppPrev').addEventListener('click', ()=>{ mppPage=Math.max(0,mppPage-1); renderMppTable(); });
document.getElementById('mppNext').addEventListener('click', ()=>{ mppPage++; renderMppTable(); });

// ================= REKAP JAM KERJA & OT PER KARYAWAN (rolling 3 bulan) =================
// - Bulan yang ditampilkan: 3 bulan terakhir dihitung mundur dari bulan aktif di
//   filter atas (state.end selalu ke-update baik lewat dropdown "Semua Bulan/Jan../..."
//   maupun date-range custom). Contoh: filter = Agustus -> tampil Jun, Jul, Agu.
// - Data karyawan ikut filter hub/site sidebar (pakai trendRecords()), TIDAK ikut
//   filter tanggal/rentang, karena rolling window-nya sendiri yang menentukan bulan.
// - "Working Hour/Day" baru terisi kalau field ai/ao (Actual In/Out, ditambahkan di
//   sync_data.py) sudah ada di data.json hasil sync. Sebelum resync jalan, kolom ini
//   otomatis tampil "-" (fallback aman, tidak error).
let whPage = 0, whPageSize = 20, whFilterText = '';

function whMonths(){
  const endMonth = parseInt(state.end.slice(5,7), 10);
  const year = state.end.slice(0,4);
  const months = [];
  for(let k=2; k>=0; k--){
    const m = endMonth - k;
    if(m >= 1) months.push({ key:`${year}-${String(m).padStart(2,'0')}`, label:MONTH_SHORT[m-1] });
  }
  return months;
}

function whAgg(){
  const months = whMonths();
  const monthKeys = new Set(months.map(mo=>mo.key));
  const rows = trendRecords().filter(r=> monthKeys.has(r.dt.slice(0,7)));
  const emp = {};
  rows.forEach(r=>{
    if(!emp[r.id]) emp[r.id] = { id:r.id, nm:r.nm, months:{} };
    const mk = r.dt.slice(0,7);
    if(!emp[r.id].months[mk]) emp[r.id].months[mk] = { hSum:0, cnt:0, durSum:0, durCnt:0 };
    const mm = emp[r.id].months[mk];
    mm.hSum += r.h; mm.cnt += 1;
    if(r.ai != null && r.ao != null){
      let dur = r.ao - r.ai; if(dur < 0) dur += 1440; // durasi lewat tengah malam
      mm.durSum += dur; mm.durCnt += 1;
    }
  });
  return { months, employees: Object.values(emp) };
}

function fmtHHMMSS(totalMinutes){
  const totalSeconds = Math.round(totalMinutes * 60);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

// Render 3 sel (OT Hour/Month, OT Hour/Day, Working Hour/Day) untuk 1 employee x 1 bulan,
// dipakai bareng baik untuk baris karyawan maupun baris Grand Total.
function whCells(mm){
  if(!mm) return '<td>-</td><td>-</td><td>-</td>';
  const otMonth = mm.hSum;
  const otDay = mm.cnt ? mm.hSum / mm.cnt : 0;
  const hasWork = mm.durCnt > 0;
  const workDayMin = hasWork ? mm.durSum / mm.durCnt : null;
  const otMonthCls = otMonth > 72 ? ' class="hl-red"' : '';       // > 72 jam/bulan -> merah
  const workCls = (workDayMin != null && workDayMin/60 > 12) ? ' class="hl-orange"' : ''; // > 12 jam/hari -> oranye
  return `<td${otMonthCls}>${H1(otMonth)}</td><td>${H1(otDay)}</td><td${workCls}>${hasWork? fmtHHMMSS(workDayMin) : '-'}</td>`;
}

function renderWorkHourTable(){
  const { months, employees } = whAgg();

  document.getElementById('whTheadGroup').innerHTML =
    '<th rowspan="2" class="wh-name-col">Nama Karyawan</th>' +
    months.map(mo=>`<th colspan="3">${mo.label}</th>`).join('');
  document.getElementById('whTheadSub').innerHTML =
    months.map(()=> '<th>OT Hour/Month</th><th>OT Hour/Day</th><th>Working Hour/Day</th>').join('');

  let list = employees;
  if(whFilterText){
    const q = whFilterText.toLowerCase();
    list = list.filter(e=> e.nm.toLowerCase().includes(q) || e.id.toLowerCase().includes(q));
  }
  list.sort((a,b)=> a.nm.localeCompare(b.nm));

  const totalPages = Math.max(1, Math.ceil(list.length / whPageSize));
  whPage = Math.min(whPage, totalPages-1);
  const pageRows = list.slice(whPage*whPageSize, whPage*whPageSize+whPageSize);

  document.getElementById('whBody').innerHTML = pageRows.map(e=>{
    const cells = months.map(mo=> whCells(e.months[mo.key])).join('');
    return `<tr><td class="wh-name-col"><b>${e.nm}</b><div class="sub">${e.id}</div></td>${cells}</tr>`;
  }).join('');

  // Grand Total dihitung dari SELURUH list yang lolos filter pencarian (bukan cuma
  // halaman yang lagi ditampilkan), biar tetap representatif walau dipaging.
  const grand = months.map(()=> ({hSum:0, cnt:0, durSum:0, durCnt:0}));
  list.forEach(e=>{
    months.forEach((mo,i)=>{
      const mm = e.months[mo.key];
      if(mm){ grand[i].hSum+=mm.hSum; grand[i].cnt+=mm.cnt; grand[i].durSum+=mm.durSum; grand[i].durCnt+=mm.durCnt; }
    });
  });
  const grandCells = grand.map(g=> whCells(g.cnt || g.durCnt ? g : null)).join('');
  document.getElementById('whFoot').innerHTML = `<tr><td class="wh-name-col"><b>Grand Total</b></td>${grandCells}</tr>`;

  document.getElementById('whPageInfo').textContent = `${list.length} karyawan · halaman ${whPage+1}/${totalPages}`;
  document.getElementById('whPrev').disabled = whPage===0;
  document.getElementById('whNext').disabled = whPage>=totalPages-1;
}

document.getElementById('whSearch').addEventListener('input', e=>{ whFilterText=e.target.value; whPage=0; renderWorkHourTable(); });
document.getElementById('whPrev').addEventListener('click', ()=>{ whPage=Math.max(0,whPage-1); renderWorkHourTable(); });
document.getElementById('whNext').addEventListener('click', ()=>{ whPage++; renderWorkHourTable(); });
document.querySelectorAll('#mppTable th[data-k]').forEach(th=>{
  th.addEventListener('click', ()=>{
    const k = th.dataset.k;
    if(k==='rank') return;
    if(mppSort.k===k) mppSort.dir*=-1; else { mppSort.k=k; mppSort.dir=-1; }
    document.querySelectorAll('#mppTable th').forEach(x=>x.classList.remove('sorted'));
    th.classList.add('sorted');
    renderMppTable();
  });
});

// ---- Insight view ----
function renderOtType(){
  const rows = filteredRecords();
  const m = {};
  rows.forEach(r=>{ m[r.ot] = (m[r.ot]||0) + r.idr; });
  const entries = Object.entries(m).sort((a,b)=>b[1]-a[1]);
  upsertChart('chartOtType', {
    type:'doughnut',
    data:{ labels: entries.map(e=>e[0]), datasets:[{data:entries.map(e=>e[1]), backgroundColor:PALETTE, borderWidth:0}]},
    options:{ responsive:true, maintainAspectRatio:false, cutout:'60%',
      plugins:{legend:{position:'bottom', labels:{boxWidth:10, usePointStyle:true, font:{size:10.5}}},
        tooltip:{callbacks:{label:c=>c.label+': '+IDR(c.parsed)}}} }
  });
}

function renderDow(){
  const rows = filteredRecords();
  const m = [0,0,0,0,0,0,0];
  rows.forEach(r=>{ const d = new Date(r.dt+'T00:00:00').getDay(); m[d]+=r.idr; });
  const order = [1,2,3,4,5,6,0];
  upsertChart('chartDow', {
    type:'bar',
    data:{ labels: order.map(i=>DOW_ID[i]), datasets:[{data: order.map(i=>m[i]), backgroundColor:'#3563e9cc', borderRadius:6}]},
    options:{ responsive:true, maintainAspectRatio:false,
      scales:{ y:{ticks:{callback:v=>(v/1e6).toFixed(0)+'Jt'}, grid:{color:'#eef0f6'}}, x:{grid:{display:false}} },
      plugins:{legend:{display:false}, tooltip:{callbacks:{label:c=>IDR(c.parsed.y)}}} }
  });
}

function renderBuMonth(){
  const rows = filteredRecords();
  const m = {};
  rows.forEach(r=>{
    const mk = r.dt.slice(0,7);
    if(!m[mk]) m[mk] = {HCI:0, AHI:0};
    m[mk][r.bu] = (m[mk][r.bu]||0) + r.idr;
  });
  const keys = Object.keys(m).sort();
  const labels = keys.map(k=> MONTH_SHORT[parseInt(k.slice(5,7))-1] + ' ' + k.slice(0,4));
  upsertChart('chartBuMonth', {
    type:'bar',
    data:{ labels, datasets:[
      {label:'HCI', data:keys.map(k=>m[k].HCI||0), backgroundColor:'#3563e9cc', borderRadius:5},
      {label:'AHI', data:keys.map(k=>m[k].AHI||0), backgroundColor:'#e5484dcc', borderRadius:5},
    ]},
    options:{ responsive:true, maintainAspectRatio:false,
      scales:{ y:{ticks:{callback:v=>(v/1e6).toFixed(0)+'Jt'}, grid:{color:'#eef0f6'}}, x:{grid:{display:false}} },
      plugins:{legend:{position:'bottom', labels:{boxWidth:10,usePointStyle:true}}} }
  });
}

// ================= MASTER RENDER =================
function safeRun(fn){
  try{ fn(); } catch(err){ console.error('render error in', fn.name, err); }
}

function renderAll(){
  if(state.view==='overview'){
    [renderKPI, renderMap, renderTrend, renderTrendCutoff, renderTopSite, renderJamDist, renderJamDistCutoff, renderJamKerjaDist, renderJamKerjaDistCutoff].forEach(safeRun);
  } else if(state.view==='mpp'){
    [renderMppStats, renderJobTitleChart, renderTopSoken, renderMppTable, renderWorkHourTable].forEach(safeRun);
  } else if(state.view==='insight'){
    [renderOtType, renderDow, renderBuMonth, renderSiteTable].forEach(safeRun);
  }
}

buildSidebar();
window.addEventListener('resize', ()=>{ if(map){ map.invalidateSize(); drawLines(); } });
renderAll();
}

boot();

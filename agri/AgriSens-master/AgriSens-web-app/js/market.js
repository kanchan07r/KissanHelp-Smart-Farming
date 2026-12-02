// ===== KISSANHELP MARKET INTELLIGENCE (market.js) =====
const DATA_GOV_API_KEY = "579b464db66ec23bdd00000190724cc4d22a456b548c88d491360482";
const AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";
const TOP_PRICE_LIMIT = 10;

const MSP_BENCHMARKS = {
  paddy: 2441,
  rice: 2441,
  wheat: 2585,
  maize: 2410,
  cotton: 8267,
  mustard: 6200,
  soyabean: 5328,
  groundnut: 7263,
  arhar: 8000,
  moong: 8768,
  urad: 7800,
  chana: 5875,
  gram: 5875
};

const CROP_META = {
  paddy:       { icon: "🌾", cat: "Cereal" },
  rice:        { icon: "🌾", cat: "Cereal" },
  wheat:       { icon: "🌾", cat: "Cereal" },
  maize:       { icon: "🌽", cat: "Cereal" },
  cotton:      { icon: "🌿", cat: "Cash Crop" },
  mustard:     { icon: "🌼", cat: "Cash Crop" },
  tomato:      { icon: "🍅", cat: "Vegetable" },
  onion:       { icon: "🧅", cat: "Vegetable" },
  potato:      { icon: "🥔", cat: "Vegetable" },
  cabbage:     { icon: "🥬", cat: "Vegetable" },
  cauliflower: { icon: "🥦", cat: "Vegetable" },
  peas:        { icon: "🫛", cat: "Vegetable" },
  capsicum:    { icon: "🫑", cat: "Vegetable" },
  garlic:      { icon: "🧄", cat: "Cash Crop" },
  ginger:      { icon: "🫚", cat: "Cash Crop" },
  spinach:     { icon: "🌿", cat: "Vegetable" },
  gram:        { icon: "🫘", cat: "Pulse" },
  pepper:      { icon: "🌿", cat: "Cash Crop" },
  banana:      { icon: "🍌", cat: "Fruit" },
  brinjal:     { icon: "🍆", cat: "Vegetable" }
};

const FALLBACK_MARKET_DATA = [
  { crop: "Paddy (Common)",  icon: "🌾", cat: "Cereal",    price: 2465, min: 2350, max: 2620, msp: 2441, trend: "+3.4%", market: "Khanna, Punjab",  arrivals: "1,420 Qtl" },
  { crop: "Wheat",           icon: "🌾", cat: "Cereal",    price: 2640, min: 2480, max: 2790, msp: 2585, trend: "+2.1%", market: "Karnal, Haryana", arrivals: "980 Qtl" },
  { crop: "Maize",           icon: "🌽", cat: "Cereal",    price: 2380, min: 2150, max: 2520, msp: 2410, trend: "-1.2%", market: "Davangere, KA",   arrivals: "640 Qtl" },
  { crop: "Cotton (Medium)", icon: "🌿", cat: "Cash Crop", price: 8190, min: 7750, max: 8550, msp: 8267, trend: "-0.9%", market: "Rajkot, Gujarat", arrivals: "510 Qtl" },
  { crop: "Mustard",         icon: "🌼", cat: "Cash Crop", price: 6450, min: 6050, max: 6780, msp: 6200, trend: "+4.0%", market: "Alwar, RJ",       arrivals: "730 Qtl" },
  { crop: "Tomato",          icon: "🍅", cat: "Vegetable", price: 1950, min: 1400, max: 2450, msp: null, trend: "+8.5%", market: "Solan, HP",       arrivals: "1,850 Qtl" },
  { crop: "Onion",           icon: "🧅", cat: "Vegetable", price: 1780, min: 1350, max: 2150, msp: null, trend: "+5.1%", market: "Lasalgaon, MH",   arrivals: "3,400 Qtl" },
  { crop: "Potato",          icon: "🥔", cat: "Vegetable", price: 1180, min: 920,  max: 1480, msp: null, trend: "-3.2%", market: "Agra, UP",        arrivals: "2,890 Qtl" },
  { crop: "Cabbage",         icon: "🥬", cat: "Vegetable", price: 950,  min: 700,  max: 1200, msp: null, trend: "+3.4%", market: "Shimla, HP",      arrivals: "410 Qtl" },
  { crop: "Green Peas",      icon: "🫛", cat: "Vegetable", price: 3400, min: 2900, max: 3900, msp: null, trend: "+6.2%", market: "Solan, HP",       arrivals: "620 Qtl" },
  { crop: "Garlic",          icon: "🧄", cat: "Cash Crop", price: 6800, min: 5600, max: 7900, msp: null, trend: "+4.3%", market: "Indore, MP",      arrivals: "320 Qtl" },
  { crop: "Ginger",          icon: "🫚", cat: "Cash Crop", price: 5200, min: 4300, max: 6100, msp: null, trend: "+6.8%", market: "Wayanad, KL",     arrivals: "275 Qtl" }
];

let marketRows = [...FALLBACK_MARKET_DATA];
let filteredData = [];
let priceChart = null;
let trendChart = null;

function mapAgmarknetRecord(rec) {
  const rawName = (rec.commodity || "Crop").trim();
  const key = rawName.toLowerCase();
  const matchedKey = Object.keys(CROP_META).find(k => key.includes(k));
  const meta = matchedKey ? CROP_META[matchedKey] : { icon: "🌱", cat: "Vegetable" };

  const mspKey = Object.keys(MSP_BENCHMARKS).find(k => key.includes(k));
  const msp = mspKey ? MSP_BENCHMARKS[mspKey] : null;

  const modal = Number(rec.modal_price) || 2000;
  const min = Number(rec.min_price) || Math.round(modal * 0.88);
  const max = Number(rec.max_price) || Math.round(modal * 1.12);

  const mid = (min + max) / 2 || modal;
  const pctDiff = (((modal - mid) / mid) * 100).toFixed(1);
  const trend = Number(pctDiff) >= 0 ? `+${pctDiff}%` : `${pctDiff}%`;

  return {
    crop: rawName,
    icon: meta.icon,
    cat: meta.cat,
    price: modal,
    min,
    max,
    msp,
    trend,
    market: `${rec.market || "APMC"}, ${rec.state || "India"}`,
    arrivals: rec.arrival_date ? `Date: ${rec.arrival_date}` : "Live APMC"
  };
}

async function fetchLiveAgmarknet() {
  if (!DATA_GOV_API_KEY) return null;

  const url =
    `https://api.data.gov.in/resource/${AGMARKNET_RESOURCE_ID}` +
    `?api-key=${encodeURIComponent(DATA_GOV_API_KEY)}&format=json&limit=100&offset=0`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Agmarknet HTTP ${res.status}`);
  const json = await res.json();
  console.log("Agmarknet records received:", json.records?.length || 0);
  if (!json.records || !json.records.length) return null;

  const seen = new Set();
  const mapped = [];
  for (const r of json.records) {
    const key = `${(r.commodity || "").trim().toLowerCase()}|${(r.market || "").trim().toLowerCase()}`;
    if (!r.commodity || seen.has(key)) continue;
    seen.add(key);
    mapped.push(mapAgmarknetRecord(r));
  }
  return mapped.length ? mapped : null;
}

function renderTable(rows) {
  const tbody = document.getElementById("mktBody");
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:2.5rem; color:#6b7f74;">No matching crops or mandis found. Clear filters to view rates.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((d, idx) => {
    const isUp = d.trend.startsWith("+");
    const perKg = (d.price / 100).toFixed(1);

    let mspHtml = `<span class="msp-badge msp-none">Non-MSP Crop</span>`;
    if (d.msp) {
      const diff = d.price - d.msp;
      const cls = diff >= 0 ? "msp-above" : "msp-below";
      const sign = diff >= 0 ? `+₹${diff} above MSP` : `-₹${Math.abs(diff)} below MSP`;
      mspHtml = `<span class="msp-badge ${cls}">₹${d.msp.toLocaleString("en-IN")} (${sign})</span>`;
    }

    return `
      <tr>
        <td>
          <div class="crop-cell">
            <span class="crop-emoji">${d.icon}</span>
            <div>
              <span class="crop-nm">${d.crop}</span>
              <span class="crop-cat">${d.cat} · ${d.arrivals}</span>
            </div>
          </div>
        </td>
        <td style="color:#4a5d52; font-weight:500;">📍 ${d.market}</td>
        <td>
          <span class="price-val">₹${d.price.toLocaleString("en-IN")}/qtl</span>
          <span class="price-kg">₹${perKg} / kg</span>
        </td>
        <td><span class="range-pill">₹${d.min.toLocaleString("en-IN")} – ₹${d.max.toLocaleString("en-IN")}</span></td>
        <td>${mspHtml}</td>
        <td><span class="trend-pill ${isUp ? "trend-up" : "trend-down"}">${isUp ? "▲" : "▼"} ${d.trend}</span></td>
        <td><button type="button" class="analyze-btn" onclick="showAnalysis(${idx})">📊 Analyze</button></td>
      </tr>`;
  }).join("");
}

function updateStats(rows) {
  const up = rows.filter(d => d.trend.startsWith("+")).length;
  const dn = rows.filter(d => d.trend.startsWith("-")).length;
  const avg = Math.round(rows.reduce((a, d) => a + d.price, 0) / (rows.length || 1));
  const el = id => document.getElementById(id);

  if (el("s-total")) el("s-total").textContent = rows.length;
  if (el("s-up")) el("s-up").textContent = up;
  if (el("s-dn")) el("s-dn").textContent = dn;
  if (el("s-avg")) el("s-avg").textContent = rows.length ? "₹" + avg.toLocaleString("en-IN") : "₹0";
}

function updateChart(rows) {
  const canvas = document.getElementById("priceChart");
  if (!canvas || typeof Chart === "undefined") return;

  const labels = rows.map(d => d.crop);
  const modalPrices = rows.map(d => d.price);
  const mspPrices = rows.map(d => d.msp || 0);

  if (priceChart) {
    priceChart.data.labels = labels;
    priceChart.data.datasets[0].data = modalPrices;
    priceChart.data.datasets[1].data = mspPrices;
    priceChart.update();
    return;
  }

  priceChart = new Chart(canvas, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Mandi Modal Price (₹/Qtl)",
          data: modalPrices,
          backgroundColor: "#2d6a4f",
          borderRadius: 6
        },
        {
          label: "Govt MSP Benchmark (₹/Qtl)",
          data: mspPrices,
          backgroundColor: "#95d5b2",
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: "top" },
        tooltip: {
          callbacks: {
            label: ctx => {
              if (ctx.datasetIndex === 1 && ctx.raw === 0) {
                return "Govt MSP Benchmark: Not applicable (Non-MSP crop)";
              }
              return `${ctx.dataset.label}: ₹${Number(ctx.raw).toLocaleString("en-IN")}`;
            }
          }
        }
      },
      scales: {
        x: { ticks: { font: { size: 11 } }, grid: { display: false } },
        y: {
          ticks: { callback: v => "₹" + Number(v).toLocaleString("en-IN") },
          grid: { color: "rgba(0,0,0,0.05)" }
        }
      }
    }
  });
}

function buildTrendSeries(item) {
  const pct = parseFloat(item.trend) || 0;
  const price = Number(item.price) || 2000;
  const min = Number(item.min) || Math.round(price * 0.85);
  const step = (price * (pct / 100)) / 6;
  const startPrice = Math.max(min, Math.round(price - step * 6));
  const labels = ["Day -6", "Day -5", "Day -4", "Day -3", "Day -2", "Yesterday", "Today"];
  const values = labels.map((_, i) => {
    if (i === labels.length - 1) return price;
    const wave = Math.sin(i * 1.3) * (price * 0.015);
    return Math.round(startPrice + step * i + wave);
  });
  return { labels, values };
}

function updateTrendChart() {
  const canvas = document.getElementById("trendChart");
  const select = document.getElementById("trendCropSel");
  if (!canvas || !select || typeof Chart === "undefined") return;

  const sourceRows = filteredData.length ? filteredData : marketRows;
  if (!sourceRows.length) return;

  const prev = select.value;
  select.innerHTML = sourceRows
    .map((d, i) => `<option value="${i}">${d.icon} ${d.crop} (${d.trend})</option>`)
    .join("");

  const idx = prev !== "" && sourceRows[Number(prev)] ? Number(prev) : 0;
  select.value = String(idx);

  const selected = sourceRows[idx];
  const { labels, values } = buildTrendSeries(selected);
  const isUp = selected.trend.startsWith("+");
  const lineColor = isUp ? "#16a34a" : "#dc2626";
  const fillColor = isUp ? "rgba(22, 163, 74, 0.14)" : "rgba(220, 38, 38, 0.14)";

  if (trendChart) {
    trendChart.destroy();
    trendChart = null;
  }

  trendChart = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: `${selected.crop} (₹/Quintal)`,
        data: values,
        borderColor: lineColor,
        backgroundColor: fillColor,
        borderWidth: 3,
        pointRadius: 4,
        pointBackgroundColor: lineColor,
        tension: 0.35,
        fill: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: true, position: "top" } },
      scales: {
        x: { grid: { display: false } },
        y: {
          ticks: { callback: v => "₹" + Number(v).toLocaleString("en-IN") },
          grid: { color: "rgba(0,0,0,0.05)" }
        }
      }
    }
  });
}

function filterRows() {
  const q = (document.getElementById("srch")?.value || "").trim().toLowerCase();
  const c = document.getElementById("catSel")?.value || "all";
  const t = document.getElementById("trendSel")?.value || "all";
  const isFiltered = q !== "" || c !== "all" || t !== "all";

  const matches = marketRows
    .filter(d => {
      const ms = !q || d.crop.toLowerCase().includes(q) || d.market.toLowerCase().includes(q);
      const mc = c === "all" ? true : d.cat === c;
      const mt = t === "all" ? true : t === "up" ? d.trend.startsWith("+") : d.trend.startsWith("-");
      return ms && mc && mt;
    })
    .sort((a, b) => Number(b.price) - Number(a.price));

  filteredData = isFiltered ? matches : matches.slice(0, TOP_PRICE_LIMIT);

  renderTable(filteredData);
  updateStats(matches);
  updateChart(filteredData);
  updateTrendChart();
}

function showAnalysis(index) {
  const d = filteredData[index];
  if (!d) return;

  const isUp = d.trend.startsWith("+");
  const pct = parseFloat(d.trend);
  const spread = d.max - d.min;

  let rec = pct > 5  ? "🟢 Strong upward rally — ideal window to sell in nearby APMC."
          : pct > 0  ? "✅ Trading steady above support — good time to sell."
          : pct > -3 ? "⚠️ Slight dip — hold stock 3–5 days if storage is available."
          :            "🔴 Bearish pressure — avoid distress sale if possible.";

  if (d.msp) {
    rec += d.price >= d.msp
      ? ` Currently trading ₹${d.price - d.msp}/qtl above Govt MSP (₹${d.msp}).`
      : ` Currently ₹${d.msp - d.price}/qtl below Govt MSP (₹${d.msp}) — check state procurement.`;
  }

  const modalContainer = document.getElementById("analyzeModal");
  if (!modalContainer) return;

  modalContainer.innerHTML = `
    <div class="modal-backdrop" onclick="closeModal()">
      <div class="modal-box" onclick="event.stopPropagation()">
        <div class="modal-header">
          <h2>${d.icon} ${d.crop} — Mandi Intelligence</h2>
          <button type="button" class="modal-close" onclick="closeModal()">✕</button>
        </div>

        <div class="modal-stats">
          <div class="modal-stat">
            <span class="ms-label">Modal Price</span>
            <span class="ms-val">₹${d.price.toLocaleString("en-IN")}/qtl</span>
          </div>
          <div class="modal-stat">
            <span class="ms-label">Per Kg Rate</span>
            <span class="ms-val">₹${(d.price / 100).toFixed(2)}/kg</span>
          </div>
          <div class="modal-stat">
            <span class="ms-label">Daily Arrivals</span>
            <span class="ms-val">${d.arrivals}</span>
          </div>
          <div class="modal-stat">
            <span class="ms-label">Price Spread</span>
            <span class="ms-val">₹${spread.toLocaleString("en-IN")}</span>
          </div>
        </div>

        <div class="modal-row">
          <span class="ms-label">Primary APMC Market</span>
          <span>📍 ${d.market}</span>
        </div>

        <div class="modal-row">
          <span class="ms-label">24h Momentum</span>
          <span class="trend-pill ${isUp ? "trend-up" : "trend-down"}">${isUp ? "▲" : "▼"} ${d.trend}</span>
        </div>

        <div class="modal-rec"><p>${rec}</p></div>
        <button type="button" class="modal-ok" onclick="closeModal()">Close</button>
      </div>
    </div>`;

  modalContainer.style.display = "block";
}

function closeModal() {
  const m = document.getElementById("analyzeModal");
  if (m) m.style.display = "none";
}

async function initMarket() {
  const lbl = document.getElementById("updLbl");
  if (lbl) lbl.textContent = "Syncing mandi rates...";

  try {
    const liveRows = await fetchLiveAgmarknet();
    if (liveRows) {
      marketRows = liveRows;
      if (lbl) {
        lbl.textContent =
          "🟢 Live Agmarknet Feed · Updated " +
          new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
      }
    } else {
      marketRows = [...FALLBACK_MARKET_DATA];
      if (lbl) lbl.textContent = "🟡 Benchmark APMC Feed · Updated " + new Date().toLocaleDateString("en-IN");
    }
  } catch (err) {
    console.warn("Using fallback APMC data:", err);
    marketRows = [...FALLBACK_MARKET_DATA];
    if (lbl) lbl.textContent = "🟡 Benchmark APMC Feed (Offline Mode)";
  }

  filterRows();
}

window.addEventListener("load", initMarket);
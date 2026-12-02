// ===== NAVIGATION MENU =====
{
  const menu = document.querySelector("#menu-btn");
  const navbar = document.querySelector(".navbar");

  if (menu && navbar) {
    menu.onclick = () => {
      menu.classList.toggle("fa-times");
      navbar.classList.toggle("active");
    };

    window.addEventListener("scroll", () => {
      menu.classList.remove("fa-times");
      navbar.classList.remove("active");
    });
  }
}

const KH_BACKEND_BASE =
  window.KH_API_BASE ||
  (window.location.port === "8000" ? "" : "http://127.0.0.1:8000");

// ===== FARM WEATHER GLASS DASHBOARD =====
const WX_META = {
  0:  { label: "Clear Sky",      icon: "☀️" },
  1:  { label: "Mainly Clear",   icon: "🌤️" },
  2:  { label: "Partly Cloudy",  icon: "⛅" },
  3:  { label: "Overcast",       icon: "☁️" },
  45: { label: "Foggy",          icon: "🌫️" },
  48: { label: "Rime Fog",       icon: "🌫️" },
  51: { label: "Light Drizzle",  icon: "🌦️" },
  53: { label: "Drizzle",        icon: "🌦️" },
  61: { label: "Light Rain",     icon: "🌧️" },
  63: { label: "Moderate Rain",  icon: "🌧️" },
  65: { label: "Heavy Rain",     icon: "⛈️" },
  80: { label: "Rain Showers",   icon: "🌦️" },
  95: { label: "Thunderstorm",   icon: "⛈️" }
};

function fmtClock(isoStr) {
  if (!isoStr) return "6:30 am";
  if (!isoStr.includes("T")) return isoStr.toLowerCase();
  const d = new Date(isoStr);
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
}

function renderWeatherUI(data) {
  const todayStr = new Date().toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short"
  });

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText("wxDateLbl", todayStr);
  setText("wxLocLbl",  `📍 ${data.location}`);
  setText("wxTempLbl", `${Math.round(data.temp)}°C`);
  setText("wxIconLbl", data.icon);
  setText("wxCondLbl", data.condition);

  setText("wxSoilLbl", `+${Math.round(data.soilTemp)}°C`);
  setText("wxWindLbl", `${Number(data.wind).toFixed(1)} m/s`);
  setText("wxRainLbl", `${Number(data.rain).toFixed(1)} mm`);
  setText("wxHumLbl",  `${Math.round(data.humidity)}%`);
  setText("wxRiseLbl", data.sunrise);
  setText("wxSetLbl",  data.sunset);

  setText("wxAdviceLbl", data.rain > 0.5
    ? "Rain detected — skip irrigation today"
    : "Today is a good day for irrigation");

  const alertBox = document.getElementById("wxAlertBox");
  const alertTxt = document.getElementById("wxAlertText");
  if (alertBox && alertTxt) {
    if (data.rainNext > 2) {
      alertBox.style.background = "#ef4444";
      alertTxt.textContent = `Rainy weather predicted in the next few days (${data.rainNext.toFixed(1)} mm). ${data.days[0].name} may not be ideal for irrigation.`;
    } else {
      alertBox.style.background = "#2d6a4f";
      alertTxt.textContent = "Clear and dry conditions expected over the next 48 hours. Safe to schedule watering and fertilizer application.";
    }
  }

  data.days.forEach((d, idx) => {
    const n = idx + 1;
    setText(`wxD${n}Name`, d.name);
    setText(`wxD${n}Temp`, `${Math.round(d.temp)}°C`);
    setText(`wxD${n}Hum`,  `Humidity ${Math.round(d.humidity)}%`);
    setText(`wxD${n}Icon`, d.icon);
  });
}

async function fetchFromOpenMeteo(city) {
  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`
  );
  if (!geoRes.ok) throw new Error("Geo failed");
  const geoData = await geoRes.json();
  if (!geoData.results || !geoData.results.length) throw new Error("Not found");

  const p = geoData.results[0];
  const wxRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code` +
    `&daily=weather_code,temperature_2m_max,precipitation_sum,sunrise,sunset` +
    `&wind_speed_unit=ms&timezone=auto&forecast_days=3`
  );
  if (!wxRes.ok) throw new Error("Forecast failed");
  const wx = await wxRes.json();

  const cur = wx.current;
  const meta = WX_META[cur.weather_code] || { label: "Partly Cloudy", icon: "⛅" };

  return {
    location: [p.name, p.admin1].filter(Boolean).join(", "),
    temp: cur.temperature_2m,
    soilTemp: cur.temperature_2m - 2,
    wind: cur.wind_speed_10m,
    rain: cur.precipitation,
    humidity: cur.relative_humidity_2m,
    condition: meta.label,
    icon: meta.icon,
    sunrise: fmtClock(wx.daily.sunrise[0]),
    sunset: fmtClock(wx.daily.sunset[0]),
    rainNext: (wx.daily.precipitation_sum[1] || 0) + (wx.daily.precipitation_sum[2] || 0),
    days: [1, 2].map(i => ({
      name: new Date(wx.daily.time[i]).toLocaleDateString("en-US", { weekday: "long" }),
      temp: wx.daily.temperature_2m_max[i],
      humidity: cur.relative_humidity_2m,
      icon: (WX_META[wx.daily.weather_code[i]] || { icon: "☀️" }).icon
    }))
  };
}

async function fetchFromWttr(city) {
  const res = await fetch(`https://wttr.in/${encodeURIComponent(city)}?format=j1`);
  if (!res.ok) throw new Error("wttr failed");
  const j = await res.json();

  const cur = j.current_condition[0];
  const area = j.nearest_area[0];
  const w1 = j.weather[1];
  const w2 = j.weather[2];
  const dayName = dateStr => new Date(dateStr).toLocaleDateString("en-US", { weekday: "long" });

  return {
    location: `${area.areaName[0].value}, ${area.region[0].value}`,
    temp: Number(cur.temp_C),
    soilTemp: Number(cur.temp_C) - 2,
    wind: Number(cur.windspeedKmph) / 3.6,
    rain: Number(cur.precipMM),
    humidity: Number(cur.humidity),
    condition: cur.weatherDesc[0].value,
    icon: Number(cur.precipMM) > 0 ? "🌧️" : "⛅",
    sunrise: w1.astronomy[0].sunrise.toLowerCase(),
    sunset: w1.astronomy[0].sunset.toLowerCase(),
    rainNext: Number(w1.hourly[4].precipMM) + Number(w2.hourly[4].precipMM),
    days: [
      { name: dayName(w1.date), temp: Number(w1.maxtempC), humidity: Number(w1.hourly[4].humidity), icon: "☀️" },
      { name: dayName(w2.date), temp: Number(w2.maxtempC), humidity: Number(w2.hourly[4].humidity), icon: "🌦️" }
    ]
  };
}

async function loadFarmWeather(cityOverride) {
  const input = document.getElementById("wxCityInput");
  const city = cityOverride || (input && input.value.trim()) || "Mohali";
  const locEl = document.getElementById("wxLocLbl");
  if (locEl) locEl.textContent = `📍 Loading ${city}...`;

  try {
    const data = await fetchFromOpenMeteo(city);
    localStorage.setItem("kissanLastCity", city);
    renderWeatherUI(data);
  } catch (e1) {
    try {
      const backup = await fetchFromWttr(city);
      localStorage.setItem("kissanLastCity", city);
      renderWeatherUI(backup);
    } catch (e2) {
      const alertBox = document.getElementById("wxAlertBox");
      const alertTxt = document.getElementById("wxAlertText");
      if (alertBox) alertBox.style.background = "#ef4444";
      if (alertTxt) {
        alertTxt.textContent =
          "Could not reach weather servers. Ensure internet access or your local backend on port 8000 is running.";
      }
    }
  }
}

// ===== SETTINGS DROPDOWN (uses page-level window.setLang when available) =====
function toggleSettings() {
  const dd = document.getElementById("settingsDropdown");
  if (dd) dd.classList.toggle("open");
}

document.addEventListener("click", function (e) {
  const wrapper = document.querySelector(".settings-wrapper");
  const dd = document.getElementById("settingsDropdown");
  if (wrapper && dd && !wrapper.contains(e.target)) {
    dd.classList.remove("open");
  }
});

// ===== ALL-INDIA LIVE SATELLITE NDVI + AUTO-SUGGEST + GEO IMAGE =====
(function () {
  const NDVI_API_URL = `${KH_BACKEND_BASE}/api/india-ndvi`;
  const SUGGEST_API_URL = `${KH_BACKEND_BASE}/api/india-suggest`;

  const POPULAR_INDIA_PLACES = [
    "Shimla, Himachal Pradesh, India",
    "Mohali, Punjab, India",
    "Chandigarh, India",
    "Karnal, Haryana, India",
    "Ludhiana, Punjab, India",
    "Amritsar, Punjab, India",
    "Nalagarh, Himachal Pradesh, India",
    "Solan, Himachal Pradesh, India",
    "Jaipur, Rajasthan, India",
    "Jodhpur, Rajasthan, India",
    "Lucknow, Uttar Pradesh, India",
    "Varanasi, Uttar Pradesh, India",
    "Patna, Bihar, India",
    "Bhopal, Madhya Pradesh, India",
    "Indore, Madhya Pradesh, India",
    "Nagpur, Maharashtra, India",
    "Nashik, Maharashtra, India",
    "Pune, Maharashtra, India",
    "Ahmedabad, Gujarat, India",
    "Surat, Gujarat, India",
    "Bengaluru, Karnataka, India",
    "Mysuru, Karnataka, India",
    "Hyderabad, Telangana, India",
    "Vijayawada, Andhra Pradesh, India",
    "Chennai, Tamil Nadu, India",
    "Coimbatore, Tamil Nadu, India",
    "Kochi, Kerala, India",
    "Kolkata, West Bengal, India",
    "Bhubaneswar, Odisha, India",
    "Guwahati, Assam, India"
  ];

  let suggestTimer = null;

  window.hideNdviSuggestions = function () {
    const box = document.getElementById("ndviSuggestBox");
    if (box) box.style.display = "none";
  };

  function renderSuggestionList(labels) {
    const inputEl = document.getElementById("ndviLocationInput");
    const box = document.getElementById("ndviSuggestBox");
    if (!box || !inputEl) return;

    if (!labels.length) {
      box.style.display = "none";
      return;
    }

    box.innerHTML = labels
      .slice(0, 7)
      .map(
        (label) => `
        <div
          class="ndvi-suggest-item"
          data-label="${label.replace(/"/g, "&quot;")}"
          style="
            padding: 9px 12px;
            font-size: 13px;
            color: #0f172a;
            background: #ffffff;
            cursor: pointer;
            border-bottom: 1px solid #f1f5f9;
          "
          onmouseover="this.style.background='#dcfce7'"
          onmouseout="this.style.background='#ffffff'"
        >
          📍 ${label}
        </div>
      `
      )
      .join("");

    box.style.display = "block";

    box.querySelectorAll(".ndvi-suggest-item").forEach((el) => {
      el.addEventListener("mousedown", (e) => {
        e.preventDefault();
        inputEl.value = el.getAttribute("data-label") || "";
        window.hideNdviSuggestions();
        window.fetchIndiaNdvi();
      });
    });
  }

  window.handleNdviSuggest = function () {
    const inputEl = document.getElementById("ndviLocationInput");
    const q = (inputEl?.value || "").trim();

    if (q.length < 2) {
      window.hideNdviSuggestions();
      return;
    }

    const localMatches = POPULAR_INDIA_PLACES.filter((item) =>
      item.toLowerCase().includes(q.toLowerCase())
    );
    renderSuggestionList(localMatches);

    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(async () => {
      try {
        const res = await fetch(`${SUGGEST_API_URL}?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = await res.json();
        const apiLabels = (data.suggestions || []).map((s) => s.label).filter(Boolean);
        const merged = [...new Set([...apiLabels, ...localMatches])];
        renderSuggestionList(merged);
      } catch (_) {}
    }, 220);
  };

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#satellite-ndvi .farm-wx-search")) {
      window.hideNdviSuggestions();
    }
  });

  window.fetchIndiaNdvi = async function () {
    const inputEl = document.getElementById("ndviLocationInput");
    const btnEl = document.getElementById("ndviSearchBtn");
    const imgEl = document.getElementById("ndviGeoMapImg");
    const phEl = document.getElementById("ndviGeoMapPlaceholder");

    const location = (inputEl?.value || "").trim();
    if (!location) return;

    if (btnEl) btnEl.disabled = true;
    const setEl = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setEl("ndviPassDate", "Scanning Sentinel-2...");
    setEl("ndviScoreVal", "...");
    setEl("ndviBadge", "Fetching...");
    setEl("ndviSummaryTxt", `Querying Sentinel-2 NDVI for ${location}...`);
    if (imgEl) imgEl.style.display = "none";
    if (phEl) {
      phEl.style.display = "flex";
      phEl.textContent = "Generating geographical NDVI image...";
    }

    try {
      const res = await fetch(NDVI_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.detail || "Unable to fetch satellite data.");
      }

      const healthyPct = Math.max(0, Math.min(100, Number(data.healthy_pct ?? 0)));
      const stressPct = 100 - healthyPct;

      setEl("ndviPassDate", data.date || "Pass: --");
      setEl("ndviCoordsLbl", data.coords || "--");
      setEl("ndviScoreVal", Number(data.ndvi ?? 0).toFixed(2));

      const badge = document.getElementById("ndviBadge");
      if (badge) {
        badge.textContent = data.status || "NDVI";
        if (data.badgeBg) badge.style.background = data.badgeBg;
        if (data.badgeColor) badge.style.color = data.badgeColor;
      }

      setEl("ndviSummaryTxt", data.summary || "");
      setEl("ndviHealthyPct", healthyPct + "%");
      setEl("ndviStressPct", stressPct + "%");

      const hBar = document.getElementById("ndviHealthyBar");
      const sBar = document.getElementById("ndviStressBar");
      if (hBar) hBar.style.width = healthyPct + "%";
      if (sBar) sBar.style.width = stressPct + "%";

      setEl("ndviActionTxt", data.action || "");

      if (data.ndvi_image_url && imgEl) {
        imgEl.src = data.ndvi_image_url;
        imgEl.style.display = "block";
        if (phEl) phEl.style.display = "none";
      } else if (phEl) {
        phEl.style.display = "flex";
        phEl.textContent = "No clear satellite map in recent window";
      }
    } catch (err) {
      setEl("ndviPassDate", "Fetch Error");
      setEl("ndviScoreVal", "--");
      setEl("ndviBadge", "Offline / Error");
      setEl(
        "ndviSummaryTxt",
        err.message + " (Make sure uvicorn app:app --reload --port 8000 is running.)"
      );
      if (phEl) {
        phEl.style.display = "flex";
        phEl.textContent = "Image unavailable";
      }
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  };
})();

// ===== STARTUP =====
window.addEventListener("load", () => {
  const savedCity = localStorage.getItem("kissanLastCity") || "Mohali";
  loadFarmWeather(savedCity);
  if (typeof window.fetchIndiaNdvi === "function") {
    window.fetchIndiaNdvi();
  }
});
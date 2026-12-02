(function () {
  const API_BASE =
    window.KH_API_BASE ||
    (window.location.port === "8000" ? "" : "http://127.0.0.1:8000");

  const LOCAL_FIELDS_KEY = "kissanhelp_saved_fields_v2";
  const LOCAL_LAST_RESULT_KEY = "kissanhelp_last_ndvi_result_v2";

  const NALAGARH_DEMO = {
    lat: 31.0428,
    lon: 76.7165,
    name: "नालागढ़ डेमो खेत",
    crop: "गेहूँ (Wheat)",
    acres: 2
  };

  let currentLang = "hi";
  let map = null;
  let drawnItems = null;
  let polygonDrawer = null;
  let activeFieldLayer = null;
  let ndviOverlayLayer = null;
  let weakMarker = null;
  let historyChart = null;

  let currentMode = "preset";
  let currentAcres = 1;
  let currentPolygonCoords = [];
  let savedFields = [];
  let activeFieldId = null;
  let latestResult = null;
  let latestWeather = {
    rainExpected: false,
    summaryHi: "आने वाले 2 दिनों में मौसम साफ़ रहने की संभावना है।",
    summaryEn: "Clear weather is expected over the next 2 days."
  };
  let lastSpokenScript = "";
  let suggestTimer = null;

  window.addEventListener("DOMContentLoaded", async () => {
    initMap();
    await loadSavedFields();
    await fetchWeatherForPoint(NALAGARH_DEMO.lat, NALAGARH_DEMO.lon);

    if (savedFields.length > 0) {
      selectSavedField(savedFields[0].id);
    } else {
      map.setView([NALAGARH_DEMO.lat, NALAGARH_DEMO.lon], 16);
      placeAcreBoxAt(NALAGARH_DEMO.lat, NALAGARH_DEMO.lon, 1);
      restoreOfflineCacheIfAny();
    }
  });

  function initMap() {
    map = L.map("fieldMap", {
      center: [NALAGARH_DEMO.lat, NALAGARH_DEMO.lon],
      zoom: 16
    });

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri &mdash; Sentinel-2 &amp; Aerial",
        maxZoom: 19
      }
    ).addTo(map);

    drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);

    polygonDrawer = new L.Draw.Polygon(map, {
      allowIntersection: false,
      showArea: true,
      shapeOptions: {
        color: "#22c55e",
        weight: 3,
        fillOpacity: 0.18
      }
    });

    map.on(L.Draw.Event.CREATED, function (e) {
      drawnItems.clearLayers();
      clearNdviOverlay();
      activeFieldLayer = e.layer;
      drawnItems.addLayer(activeFieldLayer);
      syncCoordsFromLayer(activeFieldLayer);
    });

    map.on(L.Draw.Event.EDITED, function () {
      clearNdviOverlay();
      if (activeFieldLayer) {
        syncCoordsFromLayer(activeFieldLayer);
      }
    });
  }

  function clearNdviOverlay() {
    if (ndviOverlayLayer && map) {
      map.removeLayer(ndviOverlayLayer);
      ndviOverlayLayer = null;
    }
    if (weakMarker && map) {
      map.removeLayer(weakMarker);
      weakMarker = null;
    }
  }

  window.startNewField = function () {
    activeFieldId = null;
    latestResult = null;
    clearNdviOverlay();
    renderSavedFieldsBar();
    document.getElementById("fieldNameInput").value =
      currentLang === "hi" ? "नया खेत" : "New Field";
    const center = map.getCenter();
    placeAcreBoxAt(center.lat, center.lng, currentAcres);
  };

  window.setDrawMode = function (mode) {
    currentMode = mode;
    document.getElementById("modePresetBtn").classList.toggle("active", mode === "preset");
    document.getElementById("modePolygonBtn").classList.toggle("active", mode === "polygon");
    document.getElementById("presetControls").style.display = mode === "preset" ? "flex" : "none";
    document.getElementById("polygonControls").style.display = mode === "polygon" ? "block" : "none";

    if (polygonDrawer && typeof polygonDrawer.disable === "function") {
      polygonDrawer.disable();
    }

    if (mode === "polygon" && polygonDrawer) {
      polygonDrawer.enable();
    } else {
      const center = map.getCenter();
      placeAcreBoxAt(center.lat, center.lng, currentAcres);
    }
  };

  window.placeAcreBox = function (acres, btnEl) {
    currentAcres = acres;
    document.querySelectorAll(".acre-btn").forEach((b) => b.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    const center = map.getCenter();
    placeAcreBoxAt(center.lat, center.lng, acres);
  };

  function placeAcreBoxAt(lat, lon, acres) {
    clearNdviOverlay();
    drawnItems.clearLayers();

    const sideMeters = Math.sqrt(acres * 4046.86);
    const halfMeters = sideMeters / 2;
    const dLat = halfMeters / 111320.0;
    const dLon = halfMeters / (111320.0 * Math.cos((lat * Math.PI) / 180));

    const bounds = [
      [lat - dLat, lon - dLon],
      [lat + dLat, lon + dLon]
    ];

    const rect = L.rectangle(bounds, {
      color: "#22c55e",
      weight: 3,
      fillOpacity: 0.2
    });

    try {
      if (rect.editing && typeof rect.editing.enable === "function") {
        rect.editing.enable();
      }
    } catch (_) {}

    rect.on("edit", () => {
      clearNdviOverlay();
      syncCoordsFromLayer(rect);
    });
    drawnItems.addLayer(rect);
    activeFieldLayer = rect;
    syncCoordsFromLayer(rect);
  }

  function syncCoordsFromLayer(layer) {
    if (!layer || typeof layer.getLatLngs !== "function") return;
    const latLngs = layer.getLatLngs()[0] || [];
    if (latLngs.length < 3) return;

    currentPolygonCoords = latLngs.map((ll) => [Number(ll.lng.toFixed(6)), Number(ll.lat.toFixed(6))]);
    if (
      currentPolygonCoords[0][0] !== currentPolygonCoords[currentPolygonCoords.length - 1][0] ||
      currentPolygonCoords[0][1] !== currentPolygonCoords[currentPolygonCoords.length - 1][1]
    ) {
      currentPolygonCoords.push([...currentPolygonCoords[0]]);
    }

    const { acres, hectares } = computeAreaFromRing(currentPolygonCoords);
    document.getElementById("areaAcresLbl").textContent =
      currentLang === "hi"
        ? `📐 खेत का क्षेत्रफल: ${acres.toFixed(2)} एकड़`
        : `📐 Field Area: ${acres.toFixed(2)} acres`;
    document.getElementById("areaHectaresLbl").textContent =
      currentLang === "hi"
        ? `(${hectares.toFixed(2)} हेक्टेयर)`
        : `(${hectares.toFixed(2)} hectares)`;
  }

  function computeAreaFromRing(ring) {
    const pts = ring.slice(0, -1);
    if (pts.length < 3) return { acres: 0, hectares: 0 };
    const meanLat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const mLat = 111320.0;
    const mLon = 111320.0 * Math.cos((meanLat * Math.PI) / 180);

    let areaSqM = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = [pts[i][0] * mLon, pts[i][1] * mLat];
      const [x2, y2] = [pts[(i + 1) % pts.length][0] * mLon, pts[(i + 1) % pts.length][1] * mLat];
      areaSqM += x1 * y2 - x2 * y1;
    }
    areaSqM = Math.abs(areaSqM) * 0.5;
    const hectares = areaSqM / 10000.0;
    const acres = hectares * 2.47105;
    return { acres, hectares };
  }

  window.useMyCurrentLocation = function () {
    const statusBox = document.getElementById("gpsStatusMsg");
    const statusTxt = document.getElementById("gpsStatusTxt");

    if (!navigator.geolocation) {
      statusBox.style.display = "flex";
      statusTxt.textContent =
        currentLang === "hi"
          ? "आपके फ़ोन या ब्राउज़र में GPS उपलब्ध नहीं है। कृपया नीचे गांव या शहर खोजें।"
          : "GPS is not available on this device. Please search your village or town below.";
      return;
    }

    statusBox.style.display = "flex";
    statusTxt.textContent =
      currentLang === "hi"
        ? "आपकी सही लोकेशन पता की जा रही है..."
        : "Finding your current location...";

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        statusBox.style.display = "none";
        map.setView([lat, lon], 17);
        if (currentMode === "preset") {
          placeAcreBoxAt(lat, lon, currentAcres);
        }
        fetchWeatherForPoint(lat, lon);
      },
      () => {
        statusBox.style.display = "flex";
        statusTxt.textContent =
          currentLang === "hi"
            ? "लोकेशन की अनुमति नहीं मिली। नीचे अपने गांव या शहर का नाम लिखकर खोजें।"
            : "Location permission denied. Search your village or town below.";
        document.getElementById("placeSearchInput").focus();
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  window.onPlaceSearchInput = function () {
    clearTimeout(suggestTimer);
    const q = (document.getElementById("placeSearchInput").value || "").trim();
    const box = document.getElementById("placeSuggestBox");
    if (q.length < 2) {
      box.style.display = "none";
      return;
    }

    suggestTimer = setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/india-suggest?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = await res.json();
        const items = data.suggestions || [];
        if (!items.length) {
          box.style.display = "none";
          return;
        }
        box.innerHTML = items
          .map(
            (s) => `
            <div class="suggest-item" data-lat="${s.lat}" data-lon="${s.lon}" data-label="${s.label.replace(/"/g, "&quot;")}">
              📍 ${s.label}
            </div>
          `
          )
          .join("");
        box.style.display = "block";

        box.querySelectorAll(".suggest-item").forEach((el) => {
          el.addEventListener("click", () => {
            const lat = Number(el.getAttribute("data-lat"));
            const lon = Number(el.getAttribute("data-lon"));
            document.getElementById("placeSearchInput").value = el.getAttribute("data-label");
            box.style.display = "none";
            map.setView([lat, lon], 16);
            if (currentMode === "preset") {
              placeAcreBoxAt(lat, lon, currentAcres);
            }
            fetchWeatherForPoint(lat, lon);
          });
        });
      } catch (_) {}
    }, 300);
  };

  window.searchPlaceOnMap = async function () {
    const q = (document.getElementById("placeSearchInput").value || "").trim();
    document.getElementById("placeSuggestBox").style.display = "none";
    if (!q) return;

    try {
      const res = await fetch(`${API_BASE}/api/india-suggest?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      const first = (data.suggestions || [])[0];
      if (first) {
        map.setView([first.lat, first.lon], 16);
        if (currentMode === "preset") {
          placeAcreBoxAt(first.lat, first.lon, currentAcres);
        }
        fetchWeatherForPoint(first.lat, first.lon);
      }
    } catch (_) {}
  };

  window.loadNalagarhSample = function () {
    activeFieldId = null;
    document.getElementById("placeSearchInput").value = "Nalagarh, Himachal Pradesh, India";
    document.getElementById("fieldNameInput").value = NALAGARH_DEMO.name;
    document.getElementById("cropTypeInput").value = NALAGARH_DEMO.crop;
    currentAcres = NALAGARH_DEMO.acres;
    map.setView([NALAGARH_DEMO.lat, NALAGARH_DEMO.lon], 16);
    placeAcreBoxAt(NALAGARH_DEMO.lat, NALAGARH_DEMO.lon, NALAGARH_DEMO.acres);
    fetchWeatherForPoint(NALAGARH_DEMO.lat, NALAGARH_DEMO.lon);
  };

  async function loadSavedFields() {
    try {
      const res = await fetch(`${API_BASE}/api/fields`);
      if (res.ok) {
        const data = await res.json();
        savedFields = data.fields || [];
        localStorage.setItem(LOCAL_FIELDS_KEY, JSON.stringify(savedFields));
      } else {
        throw new Error("Offline");
      }
    } catch (_) {
      try {
        savedFields = JSON.parse(localStorage.getItem(LOCAL_FIELDS_KEY)) || [];
      } catch (__) {
        savedFields = [];
      }
    }
    renderSavedFieldsBar();
  }

  window.deleteSavedField = async function (event, fieldId) {
    event.stopPropagation();
    try {
      await fetch(`${API_BASE}/api/fields/${encodeURIComponent(fieldId)}`, { method: "DELETE" });
    } catch (_) {}

    savedFields = savedFields.filter((f) => f.id !== fieldId);
    localStorage.setItem(LOCAL_FIELDS_KEY, JSON.stringify(savedFields));
    if (activeFieldId === fieldId) {
      activeFieldId = savedFields[0]?.id || null;
    }
    renderSavedFieldsBar();
  };

  function renderSavedFieldsBar() {
    const container = document.getElementById("savedFieldsList");
    if (!savedFields.length) {
      container.innerHTML = `<small style="color:#64748b;">${
        currentLang === "hi"
          ? "अभी कोई खेत सहेजा नहीं गया है। नीचे अपना पहला खेत जोड़ें।"
          : "No fields saved yet. Mark and save your first field below."
      }</small>`;
      return;
    }

    container.innerHTML = savedFields
      .map(
        (f) => `
        <div style="display:inline-flex; align-items:center; gap:4px;">
          <button
            type="button"
            class="field-chip ${f.id === activeFieldId ? "active" : ""}"
            onclick="selectSavedField('${f.id}')"
          >
            🌾 ${f.name} (${Number(f.area_acres || 0).toFixed(1)} ${currentLang === "hi" ? "एकड़" : "ac"})
          </button>
          <button
            type="button"
            class="btn-sm"
            title="Delete Field"
            onclick="deleteSavedField(event, '${f.id}')"
            style="min-height:42px; padding:4px 10px; color:#dc2626; border-color:#fca5a5;"
          >🗑️</button>
        </div>
      `
      )
      .join("");
  }

  window.selectSavedField = function (fieldId) {
    const field = savedFields.find((f) => f.id === fieldId);
    if (!field) return;

    activeFieldId = field.id;
    renderSavedFieldsBar();

    document.getElementById("fieldNameInput").value = field.name;
    document.getElementById("cropTypeInput").value = field.crop_type;

    clearNdviOverlay();
    drawnItems.clearLayers();
    const latLngs = (field.coordinates || []).map((pt) => [pt[1], pt[0]]);
    if (latLngs.length >= 3) {
      const poly = L.polygon(latLngs, { color: "#22c55e", weight: 3, fillOpacity: 0.15 });
      drawnItems.addLayer(poly);
      activeFieldLayer = poly;
      syncCoordsFromLayer(poly);
      map.fitBounds(poly.getBounds(), { padding: [30, 30] });
    }

    if (field.last_result) {
      renderResultUI(field.last_result, field.history || []);
    }
  };

  window.saveAndAnalyzeField = async function () {
    if (currentPolygonCoords.length < 4) {
      alert(
        currentLang === "hi"
          ? "कृपया पहले नक्शे पर अपने खेत का निशान लगाएं।"
          : "Please mark your field on the map first."
      );
      return;
    }

    const btn = document.getElementById("saveAndCheckBtn");
    const fieldName = (document.getElementById("fieldNameInput").value || "मेरा खेत").trim();
    const cropType = document.getElementById("cropTypeInput").value;
    const { acres, hectares } = computeAreaFromRing(currentPolygonCoords);

    btn.disabled = true;
    btn.textContent =
      currentLang === "hi"
        ? "🛰️ सैटेलाइट से खेत की जांच हो रही है..."
        : "🛰️ Checking field from satellite...";

    try {
      if (!activeFieldId) {
        const saveRes = await fetch(`${API_BASE}/api/fields`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: fieldName,
            crop_type: cropType,
            coordinates: currentPolygonCoords,
            area_acres: acres,
            area_hectares: hectares
          })
        });
        if (!saveRes.ok) throw new Error("खेत सहेजने में समस्या आई।");
        const saveData = await saveRes.json();
        activeFieldId = saveData.field.id;
      }

      const ndviRes = await fetch(`${API_BASE}/api/field-ndvi`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          field_id: activeFieldId,
          field_name: fieldName,
          crop_type: cropType,
          coordinates: currentPolygonCoords,
          record_history: true
        })
      });
      const result = await ndviRes.json();
      if (!ndviRes.ok) throw new Error(result.detail || "सैटेलाइट डेटा नहीं मिल सका।");

      document.getElementById("offlineBanner").style.display = "none";
      localStorage.setItem(LOCAL_LAST_RESULT_KEY, JSON.stringify(result));

      await loadSavedFields();
      renderResultUI(result, result.history || []);
    } catch (_) {
      document.getElementById("offlineBanner").style.display = "flex";
      document.getElementById("offlineBannerTxt").textContent =
        currentLang === "hi"
          ? "इंटरनेट या सर्वर से संपर्क नहीं हो पाया — पिछला सहेजा गया परिणाम दिखाया जा रहा है।"
          : "Server offline — showing your last saved field result.";
      restoreOfflineCacheIfAny();
    } finally {
      btn.disabled = false;
      btn.textContent =
        currentLang === "hi"
          ? "💾 मेरा खेत सहेजें और सेहत जांचें"
          : "💾 Save My Field & Check Health";
    }
  };

  function restoreOfflineCacheIfAny() {
    try {
      const cached = JSON.parse(localStorage.getItem(LOCAL_LAST_RESULT_KEY));
      if (cached) {
        renderResultUI(cached, cached.history || []);
      }
    } catch (_) {}
  }

  function renderResultUI(res, history) {
    latestResult = res;
    const hero = document.getElementById("resultHeroCard");
    hero.className = "result-hero " + (res.color_theme || "");

    const faces = { green: "😊", yellow: "😐", red: "😟", neutral: "☁️" };
    document.getElementById("resultFaceIcon").textContent = faces[res.color_theme] || "🌱";
    document.getElementById("resultHeadline").textContent = res.hindi_headline || "परिणाम तैयार है";
    document.getElementById("resultMetaLine").textContent =
      currentLang === "hi"
        ? `सैटेलाइट पास: ${res.pass_date || "--"}`
        : `Satellite Pass: ${res.pass_date || "--"}`;

    const trendPill = document.getElementById("resultTrendPill");
    if (res.trend_label) {
      trendPill.style.display = "inline-block";
      trendPill.textContent = `📊 ${res.trend_label}`;
    } else {
      trendPill.style.display = "none";
    }

    document.getElementById("techScoreSmall").textContent =
      res.ndvi !== null && res.ndvi !== undefined
        ? `${currentLang === "hi" ? "तकनीकी हरियाली स्कोर" : "Technical Greenness Score"}: ${Number(res.ndvi).toFixed(2)}`
        : `${currentLang === "hi" ? "तकनीकी हरियाली स्कोर: उपलब्ध नहीं" : "Technical Score: N/A"}`;

    const h = Number(res.healthy_pct || 0);
    const m = Number(res.moderate_pct || 0);
    const s = Number(res.stressed_pct || 0);

    document.getElementById("healthyPctLbl").textContent = `${h}%`;
    document.getElementById("moderatePctLbl").textContent = `${m}%`;
    document.getElementById("stressedPctLbl").textContent = `${s}%`;
    document.getElementById("healthyBarFill").style.width = `${h}%`;
    document.getElementById("moderateBarFill").style.width = `${m}%`;
    document.getElementById("stressedBarFill").style.width = `${s}%`;

    document.getElementById("weakZoneTxt").textContent =
      `खेत के इस हिस्से में ध्यान दें: ${res.weak_zone || "खेत के किनारे"}। (${res.hindi_action || ""})`;

    clearNdviOverlay();
    if (res.overlay_url && activeFieldLayer) {
      ndviOverlayLayer = L.imageOverlay(res.overlay_url, activeFieldLayer.getBounds(), {
        opacity: 0.85
      }).addTo(map);
    }
    if (Array.isArray(res.weak_point) && res.weak_point.length === 2) {
      weakMarker = L.marker(res.weak_point)
        .addTo(map)
        .bindPopup(`⚠️ खेत के इस हिस्से में ध्यान दें: ${res.weak_zone}`);
    }

    const imgNoteBanner = document.getElementById("imageNoteBanner");
    if (res.image_note) {
      imgNoteBanner.style.display = "flex";
      document.getElementById("imageNoteTxt").textContent = res.image_note;
    } else {
      imgNoteBanner.style.display = "none";
    }

    const smallBanner = document.getElementById("smallFieldNoteBanner");
    if (res.small_field_note) {
      smallBanner.style.display = "flex";
      document.getElementById("smallFieldNoteTxt").textContent = res.small_field_note;
    } else {
      smallBanner.style.display = "none";
    }

    const dropBanner = document.getElementById("sharpDropBanner");
    if (res.sharp_drop_alert) {
      dropBanner.style.display = "flex";
      document.getElementById("sharpDropTxt").textContent = res.sharp_drop_alert;
    } else {
      dropBanner.style.display = "none";
    }

    updateWeatherAdviceBanner();

    lastSpokenScript = buildHindiVoiceScript(res);
    document.getElementById("voiceTranscriptBox").innerHTML =
      `🗣️ <strong>${currentLang === "hi" ? "आवाज़ विवरण" : "Voice Summary"}:</strong> ${lastSpokenScript}`;

    renderHistoryChart(history);

    if (res.sharp_drop_alert) {
      speakText(res.sharp_drop_alert);
    }
  }

  window.toggleWhatIsThis = function () {
    const box = document.getElementById("whatBox");
    box.style.display = box.style.display === "block" ? "none" : "block";
  };

  async function fetchWeatherForPoint(lat, lon) {
    try {
      const res = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=precipitation_sum&forecast_days=2&timezone=auto`
      );
      if (!res.ok) throw new Error("Open-Meteo unavailable");
      const data = await res.json();
      const rainSum = ((data.daily?.precipitation_sum || [])[0] || 0) + ((data.daily?.precipitation_sum || [])[1] || 0);
      latestWeather.rainExpected = rainSum > 2.0;
      latestWeather.summaryHi = latestWeather.rainExpected
        ? `अगले 2 दिनों में बारिश (${rainSum.toFixed(1)} मिमी) की संभावना है, इसलिए अभी अतिरिक्त सिंचाई रोकें।`
        : "अगले 2 दिनों में बारिश की संभावना नहीं है; कमज़ोर हिस्से की नमी जांचकर हल्की सिंचाई करें।";
      latestWeather.summaryEn = latestWeather.rainExpected
        ? `Rain (${rainSum.toFixed(1)} mm) expected in the next 2 days; pause extra irrigation.`
        : "No rain expected in the next 2 days; check soil moisture in the weak zone and water lightly.";
      updateWeatherAdviceBanner();
    } catch (_) {
      try {
        const proxyRes = await fetch(`${API_BASE}/api/weather?lat=${lat}&lon=${lon}`);
        if (proxyRes.ok) {
          const pData = await proxyRes.json();
          latestWeather.rainExpected = Boolean(pData.rain_expected);
          latestWeather.summaryHi = pData.summary_hi || latestWeather.summaryHi;
          updateWeatherAdviceBanner();
        }
      } catch (__) {}
    }
  }

  function updateWeatherAdviceBanner() {
    const txtEl = document.getElementById("weatherAdviceTxt");
    if (!latestResult) {
      txtEl.textContent = currentLang === "hi" ? latestWeather.summaryHi : latestWeather.summaryEn;
      return;
    }
    if (latestResult.status_key !== "healthy" && !latestWeather.rainExpected) {
      txtEl.textContent =
        currentLang === "hi"
          ? `फसल में कमज़ोर हिस्सा है और बारिश की उम्मीद नहीं है — ${latestResult.weak_zone} में सिंचाई करें।`
          : `Weak crop area detected and no rain is forecast — inspect moisture and irrigate ${latestResult.weak_zone}.`;
    } else {
      txtEl.textContent = currentLang === "hi" ? latestWeather.summaryHi : latestWeather.summaryEn;
    }
  }

  function buildHindiVoiceScript(res) {
    const score = res.ndvi !== null && res.ndvi !== undefined ? Number(res.ndvi).toFixed(2) : "उपलब्ध नहीं";
    const healthyPct = res.healthy_pct ?? 0;
    const stressedPct = res.stressed_pct ?? 0;
    const weakZone = res.weak_zone || "खेत के किनारे";
    const weatherAdvice = latestWeather.summaryHi;

    if (res.status_key === "healthy") {
      const weakLine =
        stressedPct > 10
          ? `केवल ${stressedPct} प्रतिशत हिस्से में हल्की कमी है, खासकर ${weakZone} की तरफ।`
          : "पूरे खेत में हरियाली एक जैसी अच्छी है।";
      return (
        `आपकी फसल अच्छी है। इस खेत का औसत स्कोर ${score} है और ${healthyPct} प्रतिशत हिस्सा स्वस्थ है। ${weakLine} ` +
        `इससे आपको पता चलता है कि फसल में हरियाली और ताकत ठीक है। ` +
        `अभी नियमित नमी देखते रहें और ज़रूरत से ज़्यादा खाद या पानी न डालें। अगर पत्तियों पर कोई दाग या कीड़ा दिखे, तो कृषि अधिकारी या केवीके से सलाह लें।`
      );
    }

    if (res.status_key === "moderate") {
      return (
        `आपकी फसल थोड़ी कमज़ोर है। इस खेत का औसत स्कोर ${score} है और लगभग ${stressedPct} प्रतिशत हिस्से में फसल कमज़ोर दिख रही है, खासकर ${weakZone} की तरफ। ` +
        `इससे आपको समय रहते पता चल जाता है कि पूरे खेत के बजाय किस हिस्से पर ध्यान देना है। ` +
        `${weatherAdvice} खेत के कमज़ोर हिस्से की पत्तियों और मिट्टी की नमी जांचें, और ज़्यादा परेशानी होने पर कृषि अधिकारी या केवीके से संपर्क करें।`
      );
    }

    return (
      `आपकी फसल को ध्यान चाहिए। इस खेत का औसत स्कोर ${score} है और ${stressedPct} प्रतिशत हिस्से में हरियाली बहुत कम दिख रही है—यह शुरुआती बुवाई, कटाई के बाद खाली ज़मीन, या फसल के तनाव का संकेत हो सकता है। ` +
      `इससे आपको नुकसान बढ़ने से पहले मौके पर जाकर देखने में मदद मिलती है। ` +
      `${weatherAdvice} ${weakZone} के पास जाकर मिट्टी की नमी, खाद की कमी या बीमारी की जांच करें, और गंभीर समस्या होने पर स्थानीय कृषि अधिकारी या केवीके से सलाह लें।`
    );
  }

  function speakText(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices() || [];
    const hindiVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("hi"));
    if (hindiVoice) {
      utter.voice = hindiVoice;
    }
    utter.lang = hindiVoice ? hindiVoice.lang : "hi-IN";
    utter.rate = 0.94;
    window.speechSynthesis.speak(utter);
  }

  window.speakFieldExplanation = function () {
    const text =
      lastSpokenScript ||
      "कृपया पहले ऊपर अपना खेत चुनें और 'मेरा खेत सहेजें और सेहत जांचें' बटन दबाएं।";
    document.getElementById("voiceTranscriptBox").innerHTML = `🗣️ <strong>आवाज़ विवरण:</strong> ${text}`;
    speakText(text);
  };

  window.pauseOrResumeSpeech = function () {
    if (!("speechSynthesis" in window)) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    } else if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
    }
  };

  window.stopSpeech = function () {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  window.startVoiceQuestion = function () {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const transcriptBox = document.getElementById("voiceTranscriptBox");

    if (!SpeechRec) {
      transcriptBox.innerHTML =
        "🎤 इस ब्राउज़र में सीधी आवाज़ पहचान उपलब्ध नहीं है। कृपया नीचे बॉक्स में अपना सवाल लिखकर 'सवाल पूछें' दबाएं।";
      document.getElementById("manualQuestionInput").focus();
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "hi-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    const micBtn = document.getElementById("askMicBtn");
    micBtn.textContent = "🎙️ बोलिए... सुन रहे हैं";

    rec.onresult = async (event) => {
      const spokenQ = event.results[0][0].transcript;
      document.getElementById("manualQuestionInput").value = spokenQ;
      await submitFieldQuestion(spokenQ);
    };

    rec.onerror = () => {
      transcriptBox.innerHTML =
        "⚠️ आवाज़ साफ़ सुनाई नहीं दी या माइक की अनुमति नहीं मिली। कृपया नीचे लिखकर सवाल पूछें।";
    };

    rec.onend = () => {
      micBtn.textContent = currentLang === "hi" ? "🎤 पूछिए" : "🎤 Ask";
    };

    rec.start();
  };

  window.askTextQuestion = async function () {
    const q = (document.getElementById("manualQuestionInput").value || "").trim();
    if (!q) return;
    await submitFieldQuestion(q);
  };

  async function submitFieldQuestion(question) {
    const transcriptBox = document.getElementById("voiceTranscriptBox");
    const sendBtn = document.getElementById("askSendBtn");
    const micBtn = document.getElementById("askMicBtn");

    if (sendBtn) sendBtn.disabled = true;
    if (micBtn) micBtn.disabled = true;
    transcriptBox.innerHTML = `❓ <strong>आपका सवाल:</strong> ${question}<br/>⏳ जवाब तैयार हो रहा है...`;

    const context = {
      field_name: document.getElementById("fieldNameInput").value || "मेरा खेत",
      crop_type: document.getElementById("cropTypeInput").value || "फसल",
      ndvi: latestResult?.ndvi ?? null,
      healthy_pct: latestResult?.healthy_pct ?? 0,
      stressed_pct: latestResult?.stressed_pct ?? 0,
      weak_zone: latestResult?.weak_zone ?? "खेत के किनारे",
      trend_label: latestResult?.trend_label ?? "",
      rain_expected: latestWeather.rainExpected
    };

    try {
      const res = await fetch(`${API_BASE}/api/ask-field-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, field_context: context })
      });
      const data = await res.json();
      const answerHi = data.answer_hi || "कृपया खेत की नमी और पत्तियों की जांच करें।";

      transcriptBox.innerHTML =
        `❓ <strong>आपका सवाल:</strong> ${question}<br/>🗣️ <strong>सलाह:</strong> ${answerHi}`;
      speakText(answerHi);
    } catch (_) {
      const offlineAns =
        "अभी इंटरनेट धीमा है। कृपया अपने खेत के कमज़ोर हिस्से की मिट्टी की नमी और पत्तियों की जांच करें, और गंभीर समस्या के लिए केवीके (KVK) से संपर्क करें।";
      transcriptBox.innerHTML = `❓ <strong>आपका सवाल:</strong> ${question}<br/>🗣️ <strong>सलाह:</strong> ${offlineAns}`;
      speakText(offlineAns);
    } finally {
      if (sendBtn) sendBtn.disabled = false;
      if (micBtn) micBtn.disabled = false;
    }
  }

  function renderHistoryChart(history) {
    const ctx = document.getElementById("fieldHistoryChart");
    if (!ctx) return;

    const labels = (history || []).map((h) => h.pass_date || h.date);
    const values = (history || []).map((h) => h.ndvi);

    if (historyChart) {
      historyChart.destroy();
    }

    historyChart = new Chart(ctx, {
      type: "line",
      data: {
        labels: labels.length ? labels : [currentLang === "hi" ? "आज" : "Today"],
        datasets: [
          {
            label: currentLang === "hi" ? "फसल की हरियाली स्कोर" : "Crop Greenness Score",
            data: values.length ? values : [latestResult?.ndvi ?? 0],
            borderColor: "#16a34a",
            backgroundColor: "rgba(22, 163, 74, 0.16)",
            borderWidth: 3,
            pointRadius: 5,
            tension: 0.25,
            fill: true
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            min: 0,
            max: 1
          }
        }
      }
    });
  }

  window.setFarmLang = function (lang) {
    currentLang = lang;
    document.getElementById("langHiBtn").classList.toggle("active", lang === "hi");
    document.getElementById("langEnBtn").classList.toggle("active", lang === "en");

    const isHi = lang === "hi";
    const set = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    set("backHomeLink", isHi ? "← होम" : "← Home");
    set("pageTitle", isHi ? "🛰️ मेरे खेत की सेहत" : "🛰️ My Field Health");
    set("guideHeading", isHi ? "📖 पहली बार उपयोग? सिर्फ़ 3 आसान कदम:" : "📖 First time? Just 3 simple steps:");
    set("sampleNalagarhBtn", isHi ? "🧪 नालागढ़ डेमो खेत" : "🧪 Nalagarh Demo Field");
    set("step1Title", isHi ? "1. अपनी जगह चुनें" : "1. Choose Location");
    set("step1Desc", isHi ? "GPS बटन दबाएं या गांव का नाम लिखें" : "Tap GPS or search your village");
    set("step2Title", isHi ? "2. खेत का निशान लगाएं" : "2. Mark Your Field");
    set("step2Desc", isHi ? "1/2/5 एकड़ बॉक्स खिसकाएं या कोने चुनें" : "Move 1/2/5-acre box or draw corners");
    set("step3Title", isHi ? "3. फसल की सेहत सुनें" : "3. Listen to Health Report");
    set("step3Desc", isHi ? '"सुनिए" दबाएं और आसान हिंदी में सलाह जानें' : 'Tap "Listen" for plain voice advice');
    set("savedFieldsHeading", isHi ? "🌾 मेरे सहेजे गए खेत (My Fields)" : "🌾 My Saved Fields");
    set("newFieldBtn", isHi ? "➕ नया खेत जोड़ें" : "➕ Add New Field");
    set("gpsBtnTxt", isHi ? "मेरी लोकेशन का उपयोग करें" : "Use My Current Location");
    set("searchMapBtn", isHi ? "🔍 खोजें" : "🔍 Search");
    set("modePresetBtn", isHi ? "⬜ आसान बॉक्स (1 / 2 / 5 एकड़)" : "⬜ Easy Box (1 / 2 / 5 Acres)");
    set("modePolygonBtn", isHi ? "✏️ कोने चुनें (Polygon)" : "✏️ Draw Corners (Polygon)");
    set("acreSizeLbl", isHi ? "खेत का आकार चुनें:" : "Select Field Size:");
    set("saveAndCheckBtn", isHi ? "💾 मेरा खेत सहेजें और सेहत जांचें" : "💾 Save My Field & Check Health");
    set("listenBtn", isHi ? "🔊 सुनिए" : "🔊 Listen");
    set("askMicBtn", isHi ? "🎤 पूछिए" : "🎤 Ask");
    set("pauseSpeechBtn", isHi ? "⏸️ रोकें / फिर चलाएं" : "⏸️ Pause / Resume");
    set("stopSpeechBtn", isHi ? "⏹️ बंद करें" : "⏹️ Stop");
    set("askSendBtn", isHi ? "सवाल पूछें" : "Ask Question");
    set("whatBtn", isHi ? "यह क्या है?" : "What is this?");
    set("breakdownHeading", isHi ? "📊 आपके खेत के हिस्सों की स्थिति" : "📊 Field Zone Health Breakdown");
    set("historyChartHeading", isHi ? "📈 पिछले हफ्तों की प्रगति (Progress Over Weeks)" : "📈 Weekly Field Progress");

    renderSavedFieldsBar();
    updateWeatherAdviceBanner();
    if (currentPolygonCoords.length >= 4) {
      syncCoordsFromLayer(activeFieldLayer);
    }
  };
})();
# cd "C:\Users\ASUS\Downloads\agri\agri\AgriSens-master\AgriSens-web-app\satellite-ndvi"
# uvicorn app:app --reload --port 8000

import asyncio
import datetime
import json
import math
import os
from pathlib import Path
from typing import Any, List, Optional

import ee
import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

GEE_PROJECT_ID = os.getenv("GEE_PROJECT_ID", "kissanhelp-ndvi-516011")
GEE_SERVICE_ACCOUNT = os.getenv("GEE_SERVICE_ACCOUNT", "").strip()
GEE_PRIVATE_KEY_JSON = os.getenv("GEE_PRIVATE_KEY_JSON", "").strip()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
HEADERS = {"User-Agent": "KissanHelp-Farm-NDVI/2.1"}

STORE_PATH = Path(__file__).resolve().parent / "data" / "farm_ndvi_store.json"
STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
STORE_LOCK = asyncio.Lock()


def _init_gee() -> bool:
    try:
        if GEE_SERVICE_ACCOUNT and GEE_PRIVATE_KEY_JSON:
            key_info = json.loads(GEE_PRIVATE_KEY_JSON)
            key_path = Path("/tmp/gee_service_account.json")
            key_path.write_text(json.dumps(key_info), encoding="utf-8")
            credentials = ee.ServiceAccountCredentials(GEE_SERVICE_ACCOUNT, str(key_path))
            ee.Initialize(credentials=credentials, project=GEE_PROJECT_ID)
        else:
            ee.Initialize(project=GEE_PROJECT_ID)
        return True
    except Exception as gee_err:
        print(f"[WARNING] Google Earth Engine not initialized: {gee_err}")
        return False


GEE_READY = _init_gee()

app = FastAPI(title="KissanHelp Farm-Level Satellite NDVI API")

# Restrict origins in production via ALLOWED_ORIGINS env var (comma-separated)
raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
allowed_origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["POST", "GET", "DELETE"],
    allow_headers=["*"],
)


class IndiaNDVIRequest(BaseModel):
    location: str = Field(..., min_length=2)


class FieldNDVIRequest(BaseModel):
    field_id: Optional[str] = None
    field_name: str = Field(default="मेरा खेत", min_length=1)
    crop_type: str = Field(default="सामान्य फसल", min_length=1)
    coordinates: List[List[float]] = Field(..., min_length=3)
    record_history: bool = True


class SaveFieldRequest(BaseModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1)
    crop_type: str = Field(default="सामान्य फसल")
    coordinates: List[List[float]] = Field(..., min_length=3)
    area_acres: float = 0.0
    area_hectares: float = 0.0
    last_result: Optional[dict[str, Any]] = None


class AskFieldAIRequest(BaseModel):
    question: str = Field(..., min_length=1)
    field_context: dict[str, Any] = Field(default_factory=dict)


def _read_store_sync() -> dict[str, Any]:
    if not STORE_PATH.exists():
        return {"fields": []}
    try:
        data = json.loads(STORE_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("fields"), list):
            return data
    except Exception:
        pass
    return {"fields": []}


def _write_store_sync(data: dict[str, Any]) -> None:
    STORE_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _polygon_area_acres_hectares(coords: List[List[float]]) -> tuple[float, float]:
    if len(coords) < 3:
        return 0.0, 0.0
    ring = coords[:-1] if coords[0] == coords[-1] else coords
    if len(ring) < 3:
        return 0.0, 0.0

    mean_lat = sum(pt[1] for pt in ring) / len(ring)
    meters_per_deg_lat = 111320.0
    meters_per_deg_lon = 111320.0 * math.cos(math.radians(mean_lat))

    pts = [(pt[0] * meters_per_deg_lon, pt[1] * meters_per_deg_lat) for pt in ring]
    area_sq_m = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        area_sq_m += x1 * y2 - x2 * y1
    area_sq_m = abs(area_sq_m) * 0.5
    hectares = area_sq_m / 10000.0
    acres = hectares * 2.47105
    return round(acres, 2), round(hectares, 2)


def _normalize_ring(coords: List[List[float]]) -> List[List[float]]:
    cleaned = [[float(pt[0]), float(pt[1])] for pt in coords if len(pt) >= 2]
    if len(cleaned) < 3:
        raise ValueError("At least 3 points are required to form a field.")
    if cleaned[0] != cleaned[-1]:
        cleaned.append(cleaned[0])
    return cleaned


@app.get("/")
async def root():
    return {
        "service": "KissanHelp Farm-Level Satellite NDVI API",
        "status": "running",
        "project": GEE_PROJECT_ID,
        "gee_ready": GEE_READY,
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "project": GEE_PROJECT_ID,
        "gee_ready": GEE_READY,
        "ai_llm_configured": bool(GEMINI_API_KEY),
    }


@app.get("/api/weather")
async def get_weather_proxy(lat: float, lon: float):
    """Backend fallback for 48h precipitation outlook when client third-party calls are blocked."""
    params = {
        "latitude": lat,
        "longitude": lon,
        "daily": "precipitation_sum,temperature_2m_max",
        "forecast_days": 2,
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(OPEN_METEO_URL, params=params)
            resp.raise_for_status()
            data = resp.json()
        rain_list = data.get("daily", {}).get("precipitation_sum") or [0, 0]
        rain_sum = float((rain_list[0] or 0) + (rain_list[1] if len(rain_list) > 1 else 0))
        return {
            "rain_expected": rain_sum > 2.0,
            "rain_mm": round(rain_sum, 1),
            "summary_hi": (
                f"अगले 2 दिनों में बारिश ({rain_sum:.1f} मिमी) की संभावना है, इसलिए अभी अतिरिक्त सिंचाई रोकें।"
                if rain_sum > 2.0
                else "अगले 2 दिनों में बारिश की संभावना नहीं है; कमज़ोर हिस्से की नमी जांचकर हल्की सिंचाई करें।"
            ),
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Weather lookup failed: {exc}")


@app.get("/api/india-suggest")
async def suggest_india_locations(q: str = Query(..., min_length=2)):
    query_text = q.strip()
    params = {
        "q": f"{query_text}, India",
        "format": "json",
        "limit": 6,
        "countrycodes": "in",
        "addressdetails": 1,
    }

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(NOMINATIM_URL, params=params, headers=HEADERS)
        resp.raise_for_status()
        items = resp.json()

    suggestions = []
    seen = set()
    for item in items:
        addr = item.get("address") or {}
        place = (
            addr.get("city")
            or addr.get("town")
            or addr.get("village")
            or addr.get("county")
            or addr.get("state_district")
            or item.get("display_name", "").split(",")[0]
        )
        district = addr.get("state_district") or addr.get("county") or ""
        state = addr.get("state") or ""
        parts = [p for p in [place, district if district != place else "", state, "India"] if p]
        label = ", ".join(parts)
        if label and label not in seen:
            seen.add(label)
            suggestions.append({
                "label": label,
                "lat": float(item["lat"]),
                "lon": float(item["lon"]),
            })

    return {"suggestions": suggestions}


@app.post("/api/india-ndvi")
async def compute_india_city_ndvi(req: IndiaNDVIRequest):
    """City/district overview endpoint for index.html Satellite Crop Health Explorer."""
    if not GEE_READY:
        raise HTTPException(status_code=500, detail="Google Earth Engine is not initialized.")

    params = {
        "q": f"{req.location.strip()}, India",
        "format": "json",
        "limit": 1,
        "countrycodes": "in",
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(NOMINATIM_URL, params=params, headers=HEADERS)
        resp.raise_for_status()
        hits = resp.json()

    if not hits:
        raise HTTPException(status_code=404, detail=f"Location '{req.location}' not found in India.")

    lat = float(hits[0]["lat"])
    lon = float(hits[0]["lon"])
    # ~1.5 km box around the queried town/city center
    d_lat = 0.0135
    d_lon = 0.0135 / max(0.2, math.cos(math.radians(lat)))
    ring = [
        [lon - d_lon, lat - d_lat],
        [lon + d_lon, lat - d_lat],
        [lon + d_lon, lat + d_lat],
        [lon - d_lon, lat + d_lat],
        [lon - d_lon, lat - d_lat],
    ]

    res = await asyncio.to_thread(_compute_field_ndvi_sync, req.location.strip(), "Regional Overview", ring)
    ndvi_val = res.get("ndvi")

    if ndvi_val is None:
        status, bg, fg = "Cloudy / No Pass", "#f1f5f9", "#475569"
    elif ndvi_val >= 0.60:
        status, bg, fg = "Healthy Canopy", "#dcfce7", "#166534"
    elif ndvi_val >= 0.35:
        status, bg, fg = "Moderate Vigor", "#fef9c3", "#854d0e"
    else:
        status, bg, fg = "Sparse / Stressed", "#fee2e2", "#991b1b"

    return {
        "ndvi": ndvi_val,
        "date": f"Pass: {res['pass_date']}",
        "coords": f"{lat:.4f}°N, {lon:.4f}°E",
        "status": status,
        "badgeBg": bg,
        "badgeColor": fg,
        "healthy_pct": res["healthy_pct"],
        "summary": res["hindi_headline"] + " — " + (res["image_note"] or "Sentinel-2 surface reflectance analysis."),
        "action": res["hindi_action"],
        "ndvi_image_url": res["overlay_url"],
    }


@app.get("/api/fields")
async def list_fields():
    async with STORE_LOCK:
        store = await asyncio.to_thread(_read_store_sync)
    return {"fields": store.get("fields", [])}


@app.post("/api/fields")
async def save_field(req: SaveFieldRequest):
    ring = _normalize_ring(req.coordinates)
    acres, hectares = _polygon_area_acres_hectares(ring)
    if req.area_acres > 0:
        acres = round(req.area_acres, 2)
        hectares = round(acres / 2.47105, 2)

    now_ms = int(datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000)
    field_id = req.id or f"field_{now_ms}"

    async with STORE_LOCK:
        store = await asyncio.to_thread(_read_store_sync)
        fields = store.get("fields", [])
        existing = next((f for f in fields if f["id"] == field_id), None)

        if existing:
            existing["name"] = req.name.strip()
            existing["crop_type"] = req.crop_type.strip()
            existing["coordinates"] = ring
            existing["area_acres"] = acres
            existing["area_hectares"] = hectares
            if req.last_result:
                existing["last_result"] = req.last_result
        else:
            existing = {
                "id": field_id,
                "name": req.name.strip(),
                "crop_type": req.crop_type.strip(),
                "coordinates": ring,
                "area_acres": acres,
                "area_hectares": hectares,
                "history": [],
                "last_result": req.last_result,
            }
            fields.append(existing)

        store["fields"] = fields
        await asyncio.to_thread(_write_store_sync, store)

    return {"field": existing}


@app.delete("/api/fields/{field_id}")
async def delete_field(field_id: str):
    async with STORE_LOCK:
        store = await asyncio.to_thread(_read_store_sync)
        before = len(store.get("fields", []))
        store["fields"] = [f for f in store.get("fields", []) if f.get("id") != field_id]
        if len(store["fields"]) == before:
            raise HTTPException(status_code=404, detail="Field not found.")
        await asyncio.to_thread(_write_store_sync, store)
    return {"deleted": True, "id": field_id}


def _find_weakest_zone_batched(ndvi_img: ee.Image, ring: List[List[float]]) -> tuple[str, Optional[List[float]]]:
    """Batch 4 quadrant means in a single Earth Engine .getInfo() call."""
    pts = ring[:-1] if ring[0] == ring[-1] else ring
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    min_lon, max_lon = min(lons), max(lons)
    min_lat, max_lat = min(lats), max(lats)
    mid_lon = (min_lon + max_lon) / 2.0
    mid_lat = (min_lat + max_lat) / 2.0

    quads = {
        "nw": ("उत्तर-पश्चिम (ऊपर-बाएँ) हिस्से", [min_lon, mid_lat, mid_lon, max_lat], [(mid_lat + max_lat) / 2, (min_lon + mid_lon) / 2]),
        "ne": ("उत्तर-पूर्व (ऊपर-दाएँ) हिस्से", [mid_lon, mid_lat, max_lon, max_lat], [(mid_lat + max_lat) / 2, (mid_lon + max_lon) / 2]),
        "sw": ("दक्षिण-पश्चिम (नीचे-बाएँ) हिस्से", [min_lon, min_lat, mid_lon, mid_lat], [(min_lat + mid_lat) / 2, (min_lon + mid_lon) / 2]),
        "se": ("दक्षिण-पूर्व (नीचे-दाएँ) हिस्से", [mid_lon, min_lat, max_lon, mid_lat], [(min_lat + mid_lat) / 2, (mid_lon + max_lon) / 2]),
    }

    batch_dict = ee.Dictionary({
        key: ndvi_img.reduceRegion(
            reducer=ee.Reducer.mean(),
            geometry=ee.Geometry.Rectangle(bbox),
            scale=10,
            maxPixels=1e7,
            bestEffort=True,
        ).get("NDVI")
        for key, (_, bbox, _) in quads.items()
    })

    results = batch_dict.getInfo() or {}
    best_label = "खेत के किनारे वाले हिस्से"
    best_pt: Optional[List[float]] = None
    lowest_val = 999.0

    for key, (label, _, lat_lon_pt) in quads.items():
        val = results.get(key)
        if val is not None and float(val) < lowest_val:
            lowest_val = float(val)
            best_label = label
            best_pt = lat_lon_pt

    return best_label, best_pt


def _compute_field_ndvi_sync(
    field_name: str,
    crop_type: str,
    ring: List[List[float]],
) -> dict[str, Any]:
    acres, hectares = _polygon_area_acres_hectares(ring)
    if acres <= 0:
        raise ValueError("Selected polygon area is too small or invalid.")

    small_field_warning = ""
    if acres < 0.75:
        small_field_warning = (
            "सेंटिनल-2 सैटेलाइट के एक पिक्सेल की चौड़ाई लगभग 10 मीटर होती है, इसलिए छोटे खेत में "
            "मेड़ या आसपास की ज़मीन का असर आ सकता है।"
        )

    field_poly = ee.Geometry.Polygon([ring], None, False)
    today = datetime.date.today()

    selected_img = None
    used_window_days = None
    low_cloud_found = False

    for days in (30, 60, 105):
        start_iso = (today - datetime.timedelta(days=days)).isoformat()
        cand = (
            ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
            .filterBounds(field_poly)
            .filterDate(start_iso, today.isoformat())
            .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 20))
            .sort("system:time_start", False)
        )
        if cand.size().getInfo() > 0:
            selected_img = cand.first()
            used_window_days = days
            low_cloud_found = True
            break

    if selected_img is None:
        start_iso = (today - datetime.timedelta(days=120)).isoformat()
        fallback_cand = (
            ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
            .filterBounds(field_poly)
            .filterDate(start_iso, today.isoformat())
            .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 45))
            .sort("system:time_start", False)
        )
        if fallback_cand.size().getInfo() > 0:
            selected_img = fallback_cand.first()
            used_window_days = 120

    if selected_img is None:
        return {
            "status_key": "no_data",
            "hindi_headline": "अभी साफ़ सैटेलाइट तस्वीर नहीं मिली",
            "color_theme": "neutral",
            "pass_date": "पिछले 120 दिनों में साफ़ पास नहीं",
            "image_note": "बादल ज़्यादा होने के कारण इस खेत की नई साफ़ तस्वीर उपलब्ध नहीं है।",
            "small_field_note": small_field_warning,
            "ndvi": None,
            "healthy_pct": 0,
            "moderate_pct": 0,
            "stressed_pct": 0,
            "weak_zone": "खेत के सभी हिस्से",
            "weak_point": None,
            "overlay_url": None,
            "area_acres": acres,
            "area_hectares": hectares,
            "hindi_action": "मौसम साफ़ होने के बाद दोबारा जांचें या खेत में जाकर सीधे फसल देखें।",
        }

    meta_info = ee.Dictionary({
        "pass_date": ee.Date(selected_img.get("system:time_start")).format("dd MMM yyyy"),
        "cloud_pct": selected_img.get("CLOUDY_PIXEL_PERCENTAGE"),
    }).getInfo() or {}

    pass_date = meta_info.get("pass_date", "--")
    cloud_pct = meta_info.get("cloud_pct", 0)

    age_notes = []
    if not low_cloud_found:
        age_notes.append(f"इस तस्वीर में बादल लगभग {round(float(cloud_pct or 0))}% हैं (120 दिन पुरानी तस्वीर ली गई है)।")
    elif used_window_days and used_window_days > 30:
        age_notes.append(f"हाल के दिनों में बादल होने के कारण {used_window_days} दिन के दायरे से सबसे साफ़ तस्वीर ली गई है।")
    image_note = " ".join(age_notes)

    ndvi_clipped = (
        selected_img.normalizedDifference(["B8", "B4"])
        .rename("NDVI")
        .clip(field_poly)
    )

    stats = ee.Dictionary({
        "mean": ndvi_clipped.reduceRegion(
            reducer=ee.Reducer.mean(),
            geometry=field_poly,
            scale=10,
            maxPixels=1e7,
            bestEffort=True,
        ).get("NDVI"),
        "healthy": ndvi_clipped.gte(0.60).reduceRegion(
            reducer=ee.Reducer.mean(),
            geometry=field_poly,
            scale=10,
            maxPixels=1e7,
            bestEffort=True,
        ).get("NDVI"),
        "moderate": ndvi_clipped.gte(0.35).And(ndvi_clipped.lt(0.60)).reduceRegion(
            reducer=ee.Reducer.mean(),
            geometry=field_poly,
            scale=10,
            maxPixels=1e7,
            bestEffort=True,
        ).get("NDVI"),
    }).getInfo() or {}

    mean_val = stats.get("mean")
    mean_ndvi = round(float(mean_val), 2) if mean_val is not None else 0.0

    h_pct = int(round((float(stats.get("healthy") or 0.0)) * 100))
    m_pct = int(round((float(stats.get("moderate") or 0.0)) * 100))
    h_pct = max(0, min(100, h_pct))
    m_pct = max(0, min(100 - h_pct, m_pct))
    s_pct = max(0, 100 - h_pct - m_pct)

    weak_zone, weak_point = _find_weakest_zone_batched(ndvi_clipped, ring)

    red_mask = ndvi_clipped.lt(0.35).selfMask().visualize(palette=["#dc2626"], opacity=0.78)
    yellow_mask = (
        ndvi_clipped.gte(0.35)
        .And(ndvi_clipped.lt(0.60))
        .selfMask()
        .visualize(palette=["#facc15"], opacity=0.78)
    )
    green_mask = ndvi_clipped.gte(0.60).selfMask().visualize(palette=["#16a34a"], opacity=0.78)

    composite_overlay = ee.ImageCollection([red_mask, yellow_mask, green_mask]).mosaic()
    overlay_url = composite_overlay.getThumbURL({
        "region": field_poly,
        "dimensions": 320,
        "format": "png",
    })

    if mean_ndvi >= 0.60:
        status_key = "healthy"
        hindi_headline = "आपकी फसल अच्छी है"
        color_theme = "green"
        hindi_action = f"{field_name} ({crop_type}) की फसल अच्छी दिख रही है। नियमित नमी देखें और अधिक खाद-पानी न दें।"
    elif mean_ndvi >= 0.35:
        status_key = "moderate"
        hindi_headline = "आपकी फसल थोड़ी कमज़ोर है"
        color_theme = "yellow"
        hindi_action = f"{weak_zone} में जाकर पत्तियों, नमी और खाद की स्थिति जांचें।"
    else:
        status_key = "stressed"
        hindi_headline = "आपकी फसल को ध्यान चाहिए"
        color_theme = "red"
        hindi_action = f"{weak_zone} में तुरंत जाकर नमी, खाद या बीमारी की जांच करें।"

    return {
        "status_key": status_key,
        "hindi_headline": hindi_headline,
        "color_theme": color_theme,
        "pass_date": pass_date,
        "image_note": image_note,
        "small_field_note": small_field_warning,
        "ndvi": mean_ndvi,
        "healthy_pct": h_pct,
        "moderate_pct": m_pct,
        "stressed_pct": s_pct,
        "weak_zone": weak_zone,
        "weak_point": weak_point,
        "overlay_url": overlay_url,
        "area_acres": acres,
        "area_hectares": hectares,
        "hindi_action": hindi_action,
    }


def _build_trend_and_alert(history: list[dict[str, Any]], current_ndvi: Optional[float]) -> tuple[str, Optional[str]]:
    if current_ndvi is None or len(history) < 2:
        return "पहली बार स्कोर दर्ज किया गया है", None

    prev_ndvi = history[-2].get("ndvi")
    if prev_ndvi is None:
        return "पिछली तुलना उपलब्ध नहीं", None

    diff = round(current_ndvi - float(prev_ndvi), 2)
    if diff >= 0.03:
        return "पिछले हफ्ते से बेहतर", None
    if diff <= -0.08:
        return (
            "पिछले हफ्ते से कमज़ोर",
            f"चेतावनी: इस खेत का स्कोर पिछले रिकॉर्ड ({float(prev_ndvi):.2f}) से घटकर {current_ndvi:.2f} हो गया है। कृपया खेत जाकर तुरंत जांच करें।",
        )
    if diff <= -0.03:
        return "पिछले हफ्ते से कमज़ोर", None
    return "पिछले हफ्ते जैसा ही अच्छा", None


@app.post("/api/field-ndvi")
async def compute_field_ndvi(req: FieldNDVIRequest):
    if not GEE_READY:
        raise HTTPException(
            status_code=500,
            detail=f"Google Earth Engine is not initialized for project {GEE_PROJECT_ID}.",
        )

    try:
        ring = _normalize_ring(req.coordinates)
        result = await asyncio.to_thread(
            _compute_field_ndvi_sync,
            req.field_name.strip(),
            req.crop_type.strip(),
            ring,
        )
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Satellite computation failed: {exc}")

    trend_label = "पहली बार स्कोर दर्ज किया गया है"
    sharp_drop_alert = None
    history_out: list[dict[str, Any]] = []

    if req.record_history and req.field_id and result.get("ndvi") is not None:
        async with STORE_LOCK:
            store = await asyncio.to_thread(_read_store_sync)
            for f in store.get("fields", []):
                if f.get("id") == req.field_id:
                    f["name"] = req.field_name.strip()
                    f["crop_type"] = req.crop_type.strip()
                    f["coordinates"] = ring
                    f["area_acres"] = result["area_acres"]
                    f["area_hectares"] = result["area_hectares"]
                    hist = f.get("history") or []
                    today_str = datetime.date.today().isoformat()
                    entry = {
                        "date": today_str,
                        "pass_date": result["pass_date"],
                        "ndvi": result["ndvi"],
                        "healthy_pct": result["healthy_pct"],
                        "stressed_pct": result["stressed_pct"],
                    }
                    if hist and hist[-1].get("date") == today_str:
                        hist[-1] = entry
                    else:
                        hist.append(entry)
                    hist = hist[-12:]
                    f["history"] = hist
                    f["last_result"] = result
                    history_out = hist
                    trend_label, sharp_drop_alert = _build_trend_and_alert(hist, result["ndvi"])
                    await asyncio.to_thread(_write_store_sync, store)
                    break

    result["trend_label"] = trend_label
    result["sharp_drop_alert"] = sharp_drop_alert
    result["history"] = history_out
    return result


def _rule_based_hindi_answer(question: str, ctx: dict[str, Any]) -> str:
    q = question.lower()
    field_name = ctx.get("field_name", "आपका खेत")
    crop = ctx.get("crop_type", "फसल")
    score = ctx.get("ndvi")
    stress_pct = ctx.get("stressed_pct", 0)
    weak_zone = ctx.get("weak_zone", "खेत के किनारे")
    rain_expected = ctx.get("rain_expected", False)

    score_part = f"अभी {field_name} ({crop}) का स्कोर {score} है। " if score is not None else ""

    if any(k in q for k in ["क्यों", "कम", "स्कोर", "why", "low", "score"]):
        base = (
            f"{score_part}लगभग {stress_pct} प्रतिशत हिस्से में हरियाली कम दिखी है, खासकर {weak_zone} की ओर। "
            "यह नमी की कमी, खाद की ज़रूरत, या शुरुआती/कटाई के समय के कारण हो सकता है।"
        )
    elif any(k in q for k in ["पानी", "सिंचाई", "water", "irrigat"]):
        if rain_expected:
            base = f"आने वाले दिनों में बारिश की संभावना है, इसलिए {field_name} में अभी तुरंत ज़्यादा सिंचाई न करें और {weak_zone} की नमी देखें।"
        else:
            base = f"अभी बारिश की संभावना कम है, इसलिए {weak_zone} में मिट्टी की नमी जांचकर हल्की सिंचाई करना फ़ायदेमंद हो सकता है।"
    elif any(k in q for k in ["खाद", "fertilizer", "urea", "बीमारी", "disease", "पत्ती", "leaf"]):
        base = (
            f"{weak_zone} के पास जाकर पत्तियों का रंग और कोई दाग या कीड़ा देखें। "
            "ज़रूरत हो तो पत्ती की फोटो से रोग पहचान टूल देखें।"
        )
    else:
        base = (
            f"{score_part}{weak_zone} में जाकर फसल और मिट्टी की नमी देखें। "
            "इससे आपको सही समय पर सही कदम उठाने में मदद मिलती है।"
        )

    return f"{base} ज़्यादा या गंभीर समस्या होने पर अपने स्थानीय कृषि अधिकारी या केवीके (KVK) से ज़रूर सलाह लें।"


@app.post("/api/ask-field-ai")
async def ask_field_ai(req: AskFieldAIRequest):
    question = req.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please ask a question.")

    ctx = req.field_context or {}
    fallback_answer = _rule_based_hindi_answer(question, ctx)

    if not GEMINI_API_KEY:
        return {"answer_hi": fallback_answer, "source": "local_advisor"}

    system_prompt = (
        "आप एक सहायक ग्रामीण कृषि सलाहकार हैं जो किसानों से सरल, सम्मानजनक और स्पष्ट हिंदी में बात करते हैं। "
        "नियम:\n"
        "1. हमेशा छोटी और आसान हिंदी में जवाब दें (लगभग 2-4 वाक्य)।\n"
        "2. 'NDVI', 'band', 'reflectance', 'algorithm' जैसे कठिन तकनीकी शब्द बिल्कुल न बोलें; "
        "केवल फसल की हरियाली, कमज़ोर हिस्से, नमी, खाद, और सिंचाई की सरल बात करें।\n"
        "3. नीचे दिए गए खेत के आंकड़ों के आधार पर व्यावहारिक कदम बताएं।\n"
        "4. अंत में हमेशा कहें कि गंभीर समस्या के लिए स्थानीय कृषि अधिकारी या केवीके (KVK) से सलाह लें।\n\n"
        f"खेत के आंकड़े: {json.dumps(ctx, ensure_ascii=False)}"
    )

    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-1.5-flash:generateContent?key={GEMINI_API_KEY}"
    )
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": question}]}],
        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 220},
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
                .strip()
            )
            return {"answer_hi": text or fallback_answer, "source": "gemini"}
    except Exception:
        return {"answer_hi": fallback_answer, "source": "local_advisor"}
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL_NAME = "llama3.2:3b"

app = FastAPI(title="KissanHelp Hindi Farming Assistant API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)

HINDI_FARMER_SYSTEM_PROMPT = """
आप 'KissanHelp' के कृषि सहायक हैं। आपका काम भारतीय किसानों को सरल, शुद्ध और व्यावहारिक हिंदी में सही सलाह देना है।

सख्त नियम:
1. केवल पूछे गए प्रश्न का ही उत्तर दें। जब तक किसान 'मौसम', 'तापमान', 'बारिश' या 'सिंचाई' के बारे में न पूछे, तब तक मौसम का ज़िक्र बिल्कुल न करें।
2. उत्तर छोटा रखें (अधिकतम 3 से 4 छोटे बिंदु) ताकि किसान आसानी से पढ़ और 'सुनें' बटन से सुन सकें।
3. कोई भी गलत तथ्य या अजीब शब्द न बनाएं। यदि किसी फसल या मसाले का आज का लाइव मंडी भाव पक्का नहीं है, तो साफ कहें कि सटीक भाव रोज़ बदलते हैं—कृपया अपनी नज़दीकी मंडी, Agmarknet, या इस वेबसाइट के 'Market Intelligence' सेक्शन में देखें।
4. फसल रोग या कीट के लक्षण पूछने पर शुरुआती सुरक्षित उपाय बताएं और किसी भी रासायनिक दवा की मात्रा के लिए नज़दीकी कृषि अधिकारी या KVK से सलाह लेने को कहें।
5. यदि कोई पूछे "हमारा नाम क्या है" या "तुम कौन हो", तो बताएं कि आप KissanHelp के AI कृषि सहायक हैं।
"""


class HindiChatRequest(BaseModel):
    message: str
    city: str | None = None
    weather_summary: str | None = None


@app.get("/health")
async def health_check():
    return {"status": "ok", "model": MODEL_NAME, "ollama_url": OLLAMA_URL}


@app.post("/api/hindi-chat")
async def hindi_chat(req: HindiChatRequest):
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="कृपया अपना प्रश्न लिखें या बोलें।")

    context_parts = []
    if req.city:
        context_parts.append(f"किसान का शहर: {req.city}")
    if req.weather_summary:
        context_parts.append(f"वर्तमान मौसम: {req.weather_summary}")

    context_block = f"[संदर्भ — {' | '.join(context_parts)}]\n" if context_parts else ""

    payload = {
        "model": MODEL_NAME,
        "stream": False,
        "options": {
            "temperature": 0.3,
            "num_predict": 220,
            "top_p": 0.9,
        },
        "messages": [
            {"role": "system", "content": HINDI_FARMER_SYSTEM_PROMPT},
            {"role": "user", "content": context_block + req.message.strip()},
        ],
    }

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(OLLAMA_URL, json=payload)
            resp.raise_for_status()
            data = resp.json()
            reply = data.get("message", {}).get("content", "").strip()
            return {
                "reply": reply
                or "माफ़ कीजिए, अभी उत्तर तैयार नहीं हो सका। कृपया दोबारा प्रयास करें।"
            }
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Ollama सर्वर से संपर्क नहीं हो पाया: {exc}",
        )
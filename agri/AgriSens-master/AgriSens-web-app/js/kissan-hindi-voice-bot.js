(function () {
  const API_URL = "http://127.0.0.1:8000/api/hindi-chat";
  const INITIAL_GREETING =
    "नमस्ते! आप मौसम, फसल, बीमारी या उपाय के बारे में लिखकर या 🎤 माइक दबाकर हिंदी में पूछ सकते हैं।";

  const css = document.createElement("style");
  css.textContent = `
    #khHindiBotBtn {
      position: fixed;
      bottom: 24px;
      left: 24px;
      z-index: 2150;
      background: #1b4332;
      color: #ffffff;
      border: 2px solid #65d65c;
      border-radius: 999px;
      padding: 11px 16px;
      font-size: 13.5px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.25);
    }
    #khHindiBotWindow {
      display: none;
      position: fixed;
      bottom: 78px;
      left: 24px;
      width: 365px;
      max-width: calc(100vw - 48px);
      height: 475px;
      background: #ffffff;
      border: 1px solid #d5e2db;
      border-radius: 16px;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.22);
      z-index: 2250;
      flex-direction: column;
      overflow: hidden;
      font-family: "Poppins", sans-serif;
    }
    #khHindiBotWindow.open { display: flex; }
    #khHindiBotHeader {
      background: #1b4332;
      color: #ffffff;
      padding: 12px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 14px;
      font-weight: 700;
    }
    .kh-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    #khClearChatBtn {
      background: rgba(255, 255, 255, 0.16);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.28);
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    #khClearChatBtn:hover {
      background: rgba(255, 255, 255, 0.26);
    }
    #khQuickChips {
      display: flex;
      gap: 6px;
      padding: 8px 10px;
      background: #eef7f1;
      border-bottom: 1px solid #dce9e1;
      overflow-x: auto;
      flex-shrink: 0;
    }
    .kh-chip {
      background: #ffffff;
      color: #1b4332;
      border: 1px solid #95d5b2;
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .kh-chip:hover {
      background: #2d6a4f;
      color: #ffffff;
    }
    #khHindiBotMsgs {
      flex: 1;
      padding: 12px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      background: #f8fbf9;
      font-size: 13px;
    }
    .kh-b-msg {
      padding: 9px 11px;
      border-radius: 11px;
      max-width: 88%;
      line-height: 1.48;
      text-transform: none;
      white-space: pre-wrap;
    }
    .kh-b-msg.user {
      align-self: flex-end;
      background: #2d6a4f;
      color: #ffffff;
    }
    .kh-b-msg.bot {
      align-self: flex-start;
      background: #e6f4ea;
      color: #14281d;
    }
    .kh-speak-btn {
      margin-top: 6px;
      background: rgba(27, 67, 50, 0.1);
      color: #1b4332;
      border: none;
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    #khHindiBotForm {
      display: flex;
      gap: 6px;
      padding: 10px;
      border-top: 1px solid #e2ece6;
      background: #ffffff;
    }
    #khMicBtn {
      background: #f1f5f9;
      color: #1b4332;
      border: 1.5px solid #2d6a4f;
      border-radius: 8px;
      padding: 0 10px;
      font-size: 15px;
      cursor: pointer;
    }
    #khMicBtn.listening {
      background: #dc2626;
      color: #ffffff;
      border-color: #dc2626;
    }
    #khHindiBotInput {
      flex: 1;
      padding: 8px 10px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
      text-transform: none;
    }
    #khHindiBotSend {
      background: #2d6a4f;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 0 12px;
      font-weight: 600;
      cursor: pointer;
    }
  `;
  document.head.appendChild(css);

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.id = "khHindiBotBtn";
  toggleBtn.textContent = "🎤 किसान AI (हिंदी)";

  const win = document.createElement("div");
  win.id = "khHindiBotWindow";
  win.innerHTML = `
    <div id="khHindiBotHeader">
      <span>🌾 KissanHelp हिंदी सहायक</span>
      <div class="kh-header-actions">
        <button type="button" id="khClearChatBtn" title="चैट साफ़ करें">साफ़ करें</button>
        <button type="button" id="khHindiBotClose" style="background:none;color:#fff;font-size:18px;cursor:pointer;">&times;</button>
      </div>
    </div>
    <div id="khQuickChips">
      <button type="button" class="kh-chip" data-q="आज के मौसम के अनुसार सिंचाई कब करनी चाहिए?">🌦️ मौसम व सिंचाई</button>
      <button type="button" class="kh-chip" data-q="इस मौसम में कौन सी फसल लगाना सही रहेगा?">🌱 फसल सलाह</button>
      <button type="button" class="kh-chip" data-q="फसल की पत्तियों पर पीले या काले धब्बे दिखें तो क्या उपाय करें?">🩺 रोग व उपाय</button>
      <button type="button" class="kh-chip" id="khMandiChipBtn" data-q="आज के मंडी रुझान और संतुलित खाद के बारे में सरल हिंदी में बताएं।">📊 मंडी व खाद</button>
    </div>
    <div id="khHindiBotMsgs">
      <div class="kh-b-msg bot">${INITIAL_GREETING}</div>
    </div>
    <form id="khHindiBotForm">
      <button type="button" id="khMicBtn" title="हिंदी में बोलें" aria-label="हिंदी में बोलें">🎤</button>
      <input type="text" id="khHindiBotInput" placeholder="यहाँ लिखें या माइक दबाएं..." required />
      <button type="submit" id="khHindiBotSend">भेजें</button>
    </form>
  `;

  document.body.appendChild(toggleBtn);
  document.body.appendChild(win);

  const msgsEl = win.querySelector("#khHindiBotMsgs");
  const formEl = win.querySelector("#khHindiBotForm");
  const inputEl = win.querySelector("#khHindiBotInput");
  const micBtn = win.querySelector("#khMicBtn");
  const clearBtn = win.querySelector("#khClearChatBtn");

  toggleBtn.addEventListener("click", () => win.classList.toggle("open"));
  win.querySelector("#khHindiBotClose").addEventListener("click", () => win.classList.remove("open"));

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      msgsEl.innerHTML = `<div class="kh-b-msg bot">${INITIAL_GREETING}</div>`;
    });
  }

  win.querySelectorAll(".kh-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      sendQuestion(chip.getAttribute("data-q"));
    });
  });

  function speakHindi(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "hi-IN";
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  }

  function appendBotMessage(text) {
    const wrap = document.createElement("div");
    wrap.className = "kh-b-msg bot";

    const textNode = document.createElement("div");
    textNode.textContent = text;
    wrap.appendChild(textNode);

    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "kh-speak-btn";
    speakBtn.textContent = "🔊 सुनें";
    speakBtn.addEventListener("click", () => speakHindi(text));
    wrap.appendChild(speakBtn);

    msgsEl.appendChild(wrap);
    msgsEl.scrollTop = msgsEl.scrollHeight;
    return textNode;
  }

  function appendUserMessage(text) {
    const div = document.createElement("div");
    div.className = "kh-b-msg user";
    div.textContent = text;
    msgsEl.appendChild(div);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  function isWeatherRelated(query) {
    const q = (query || "").toLowerCase();
    const keywords = [
      "मौसम", "वेदर", "बारिश", "वर्षा", "सिंचाई", "तापमान", "धूप", "ठंड", "गर्मी", "पानी",
      "weather", "rain", "temp", "temperature", "irrigation", "humidity", "forecast"
    ];
    return keywords.some((word) => q.includes(word));
  }

  function getWeatherSummary(query) {
    if (!isWeatherRelated(query)) return "";
    const temp = document.getElementById("wxTempLbl")?.textContent?.trim() || "";
    const cond = document.getElementById("wxCondLbl")?.textContent?.trim() || "";
    const rain = document.getElementById("wxRainLbl")?.textContent?.trim() || "";
    return [temp, cond, rain ? `वर्षा: ${rain}` : ""].filter(Boolean).join(", ");
  }

  async function sendQuestion(questionText) {
    const q = (questionText || "").trim();
    if (!q) return;

    appendUserMessage(q);
    inputEl.value = "";
    const statusNode = appendBotMessage("उत्तर तैयार किया जा रहा है...");

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: q,
          city: localStorage.getItem("kissanLastCity") || "Mohali",
          weather_summary: getWeatherSummary(q)
        })
      });
      const data = await res.json();
      const finalReply = res.ok
        ? data.reply
        : (data.detail || "उत्तर प्राप्त करने में समस्या आई।");
      statusNode.textContent = finalReply;
      msgsEl.scrollTop = msgsEl.scrollHeight;
    } catch (_) {
      statusNode.textContent = "बैकएंड सर्वर (port 8000) चालू नहीं है। कृपया पहले सर्वर शुरू करें।";
    }
  }

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    sendQuestion(inputEl.value);
  });

  // Speech Recognition (Hindi hi-IN)
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRec && micBtn) {
    const recognition = new SpeechRec();
    recognition.lang = "hi-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    let isListening = false;

    recognition.onstart = () => {
      isListening = true;
      micBtn.classList.add("listening");
      inputEl.placeholder = "बोलिए... (सुन रहा हूँ)";
    };

    recognition.onresult = (event) => {
      const spoken = event.results[0]?.[0]?.transcript || "";
      if (spoken) {
        inputEl.value = spoken;
        sendQuestion(spoken);
      }
    };

    recognition.onerror = (event) => {
      const errMap = {
        "no-speech": "आवाज़ सुनाई नहीं दी। कृपया फिर से बोलें।",
        "not-allowed": "माइक्रोफ़ोन की अनुमति दें।",
        "audio-capture": "माइक्रोफ़ोन उपलब्ध नहीं है।"
      };
      appendBotMessage(errMap[event.error] || `माइक त्रुटि: ${event.error}`);
    };

    recognition.onend = () => {
      isListening = false;
      micBtn.classList.remove("listening");
      inputEl.placeholder = "यहाँ लिखें या माइक दबाएं...";
    };

    micBtn.addEventListener("click", () => {
      if (isListening) {
        recognition.stop();
      } else {
        try {
          recognition.start();
        } catch (_) {
          recognition.stop();
        }
      }
    });
  } else if (micBtn) {
    micBtn.title = "यह ब्राउज़र वॉइस इनपुट का समर्थन नहीं करता";
  }
})();
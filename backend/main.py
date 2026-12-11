import os, json, pathlib
from typing import Optional
from dotenv import load_dotenv
load_dotenv()
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
import gnani, llm, db, parse, safety, tax

app = FastAPI(title="SAARTHI AI"); db.init()
DATA = pathlib.Path(__file__).parent / "data"
TTS_LANG = {"hi": "hi-IN", "en": "en-IN", "hinglish": "hi-en"}

@app.get("/api/status")
def status():
    return {"gnani": gnani.configured(), "llm": llm.configured(), "stt_model": os.getenv("GNANI_STT_MODEL", "prisma-v3.0"),
            "tts_model": os.getenv("GNANI_TTS_MODEL", "timbre-v2.5")}

# ---------- Voice (real Gnani calls; errors are passed through honestly) ----------
@app.post("/api/voice/stt")
async def voice_stt(audio: UploadFile = File(...), language_code: str = Form("hi-IN,en-IN")):
    try: r = await gnani.stt(await audio.read(), audio.filename or "speech.wav", language_code)
    except gnani.GnaniError as e: raise HTTPException(e.status, e.msg)
    return {"transcript": r.get("transcript", ""), "detected_language_code": r.get("detected_language_code"), "engine": "gnani " + r.get("model", "")}

class TTSIn(BaseModel): text: str; lang: str = "hinglish"; slow: bool = False
@app.post("/api/voice/tts")
async def voice_tts(b: TTSIn):
    try: audio = await gnani.tts(b.text, TTS_LANG.get(b.lang, "hi-IN"), b.slow)
    except gnani.GnaniError as e: raise HTTPException(e.status, e.msg)
    return Response(audio, media_type="audio/wav")

# ---------- Finance ----------
class TxIn(BaseModel): kind: str; category: str; amount: float; note: str = ""
class TxBatch(BaseModel): items: list[TxIn]; source: str = "manual"
@app.post("/api/transactions")
def add_tx(b: TxBatch): db.add([i.model_dump() for i in b.items], b.source if b.source in ("voice", "manual") else "manual"); return {"ok": True}
@app.get("/api/summary")
def summary(lang: str = "hinglish"): return db.summary(lang)
@app.delete("/api/transactions")
def wipe(): db.delete_all(); return {"ok": True}

# ---------- Tax ----------
class TaxIn(BaseModel):
    age: Optional[int] = Field(None, ge=0, le=120); pension_annual: Optional[float] = Field(None, ge=0); fd_interest_annual: Optional[float] = Field(None, ge=0)
    other_income_annual: float = Field(0, ge=0); other_deductions_old: float = Field(0, ge=0)
@app.post("/api/tax/estimate")
def tax_estimate(b: TaxIn):
    try: return tax.estimate(b.age, b.pension_annual, b.fd_interest_annual, b.other_income_annual, b.other_deductions_old)
    except (OSError, ValueError, KeyError) as e: raise HTTPException(500, f"tax_rules.json problem: {e}")

# ---------- Schemes / Explain ----------
@app.get("/api/schemes")
def schemes():
    try: return json.loads((DATA / "schemes.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as e: raise HTTPException(500, f"schemes.json problem: {e}")

class ExplainIn(BaseModel): text: str; lang: str = "hinglish"
@app.post("/api/explain")
async def explain(b: ExplainIn):
    a = safety.analyze(b.text, b.lang)
    ai = await llm.ask(f"Explain this message to a senior citizen: what it means, whether any action is needed, any deadline. "
                       f"Warning signs found by a checker: {a['flags']}. Message: {b.text}", b.lang)
    a["explanation"] = ai or {"en": "Automatic plain-language explanation needs an LLM key. Warning-sign check is shown below.",
        "hi": "आसान भाषा में पूरा विवरण के लिए LLM कुंजी चाहिए। नीचे चेतावनी की जाँच दिखाई गई है।",
        "hinglish": "Poori saral vyakhya ke liye LLM key chahiye. Neeche warning-sign ki jaanch hai."}[b.lang]
    a["ai_used"] = bool(ai); return a

# ---------- Conversation ----------
T = {"hinglish": {"found": "Maine ye samjha: {items}. Kya main ise save kar doon?", "income": "aay", "expense": "kharch",
        "fallback": "Main kharch likhne, tax samjhane, sarkari yojana batane ya koi message samjhane mein madad kar sakta hoon. Boliye."},
     "hi": {"found": "मैंने ये समझा: {items}। क्या मैं इसे सेव कर दूं?", "income": "आय", "expense": "खर्च",
        "fallback": "मैं खर्च लिखने, टैक्स समझाने, सरकारी योजना बताने या कोई मैसेज समझाने में मदद कर सकता हूं। बोलिए।"},
     "en": {"found": "Here is what I understood: {items}. Shall I save this?", "income": "income", "expense": "expense",
        "fallback": "I can help you record expenses, understand tax, find government schemes, or explain a message. Please tell me."}}
TAX_FALLBACK = {"en": "Whether you owe tax depends on the financial year, your age, the tax regime, all your income and deductions. Open the Tax Assistant tab, enter your annual pension and FD interest, and I will show an illustrative estimate. Please confirm on incometax.gov.in.",
    "hi": "टैक्स लगेगा या नहीं, यह वित्त वर्ष, आपकी उम्र, टैक्स व्यवस्था, कुल आय और कटौतियों पर निर्भर है। टैक्स असिस्टेंट टैब में पेंशन और FD ब्याज भरें, मैं अनुमान दिखाऊंगा। कृपया incometax.gov.in पर पुष्टि करें।",
    "hinglish": "Tax lagega ya nahi, ye financial year, aapki umar, tax regime, kul aay aur deductions par nirbhar hai. Tax Assistant tab mein pension aur FD interest bharein, main andaza dikhaunga. Kripya incometax.gov.in par confirm karein."}

class ChatIn(BaseModel): message: str; lang: str = "hinglish"
@app.post("/api/chat")
async def chat(b: ChatIn):
    m, lang = b.message, b.lang if b.lang in T else "hinglish"
    low = m.lower()
    if any(k in low for k in ("tax", "itr", "tds", "form 16", "टैक्स", "कर ")):
        r = await llm.ask(m, lang, "Tax question. Explain simply, ask for missing info, do not give a bare yes/no.")
        return {"reply": r or TAX_FALLBACK[lang], "transactions": [], "intent": "tax"}
    if any(k in low for k in ("otp", "link", "click", "kyc", "block", "scam", "fraud", "message aaya", "मैसेज", "धोखा")):
        a = safety.analyze(m, lang)
        return {"reply": a["risk_label"] + " " + " ".join(a["verify_steps"][:3]), "transactions": [], "intent": "safety"}
    if any(k in low for k in ("yojana", "scheme", "योजना")):
        names = ", ".join(s["name"] for s in json.loads((DATA / "schemes.json").read_text(encoding="utf-8-sig"))["schemes"])
        return {"reply": {"en": f"Some schemes to check: {names}. See the Government Guide tab for official links.",
                          "hi": f"देखने लायक कुछ योजनाएं: {names}। आधिकारिक लिंक सरकारी गाइड टैब में हैं।",
                          "hinglish": f"Dekhne layak kuch yojanaen: {names}. Official link Government Guide tab mein hain."}[lang],
                "transactions": [], "intent": "schemes"}
    txs = parse.parse_transactions(m)
    if txs:
        items = "; ".join(f"₹{t['amount']:,.0f} {t['category'].replace('_', ' ')} ({T[lang][t['kind']]})" for t in txs)
        return {"reply": T[lang]["found"].format(items=items), "transactions": txs, "intent": "finance"}
    r = await llm.ask(m, lang)
    return {"reply": r or T[lang]["fallback"], "transactions": [], "intent": "general"}
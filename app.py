"""BriefReady server. Request text is never saved or logged; only optional accounts are stored."""
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import ai
import analyzer
import auth

STATIC = Path(__file__).parent / "static"
app = FastAPI(title="BriefReady")
app.include_router(auth.router)


class RequestText(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


class ReplyText(BaseModel):
    reply: str = Field(min_length=1, max_length=8000)
    open_ids: list[str]


@app.get("/api/status")
def status():
    return {"ai": ai.enabled()}


@app.post("/api/analyse")
def analyse(body: RequestText):
    points, ai_status = ai.improve(body.text, analyzer.analyse(body.text))
    if not analyzer.quotes_are_real(body.text, points):
        points, ai_status = analyzer.analyse(body.text), "unavailable"
    return {"points": points, "vague": analyzer.vague_words(body.text), "ai": ai_status}


@app.post("/api/reply")
def reply(body: ReplyText):
    known = {p[0] for p in analyzer.POINTS}
    open_ids = [i for i in body.open_ids if i in known]
    return {"updates": analyzer.proposed_updates(body.reply, open_ids)}


@app.get("/")
def home():
    return FileResponse(STATIC / "index.html")


app.mount("/static", StaticFiles(directory=STATIC), name="static")

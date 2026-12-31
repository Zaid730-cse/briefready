"""Optional accounts, kept in a local SQLite file.

Stored: name, email, a salted password hash and hashed session tokens.
Request text and briefs are never stored.
"""
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/auth")
COOKIE = "briefready_session"
WEEK = 7 * 24 * 3600
ITERATIONS = 600_000
MAX_FAILS, LOCK_SECONDS = 5, 300
fails: dict[str, list[float]] = {}


def db():
    con = sqlite3.connect(os.getenv("BRIEFREADY_DB") or Path(__file__).parent / "accounts.db")
    con.executescript(
        "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, salt BLOB, hash BLOB);"
        "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires REAL);")
    return con


def hashed(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


class Login(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


class Signup(Login):
    name: str = Field(max_length=60)


def start_session(con, request, response, user_id):
    token = secrets.token_urlsafe(32)
    con.execute("DELETE FROM sessions WHERE expires < ?", (time.time(),))
    con.execute("INSERT INTO sessions VALUES (?,?,?)", (digest(token), user_id, time.time() + WEEK))
    response.set_cookie(COOKIE, token, max_age=WEEK, httponly=True, samesite="strict",
                        secure=request.url.scheme == "https")


@router.post("/signup")
def signup(body: Signup, request: Request, response: Response):
    name, email = body.name.strip(), body.email.strip().lower()
    if not name:
        raise HTTPException(400, "Enter your name.")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(400, "Enter a valid email address.")
    if len(body.password) < 8:
        raise HTTPException(400, "Use a password of at least 8 characters.")
    salt = secrets.token_bytes(16)
    with closing(db()) as con, con:
        try:
            user = con.execute("INSERT INTO users(name,email,salt,hash) VALUES (?,?,?,?)",
                               (name, email, salt, hashed(body.password, salt)))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "That email already has an account. Log in instead.")
        start_session(con, request, response, user.lastrowid)
    return {"name": name, "email": email}


@router.post("/login")
def login(body: Login, request: Request, response: Response):
    email = body.email.strip().lower()
    recent = [t for t in fails.get(email, []) if time.time() - t < LOCK_SECONDS]
    if len(recent) >= MAX_FAILS:
        raise HTTPException(429, "Too many attempts. Wait 5 minutes and try again.")
    with closing(db()) as con, con:
        row = con.execute("SELECT id,name,salt,hash FROM users WHERE email=?", (email,)).fetchone()
        # Hash even for unknown emails, so timing does not reveal who has an account.
        attempt = hashed(body.password, row[2] if row else b"0" * 16)
        if not row or not hmac.compare_digest(attempt, row[3]):
            fails[email] = recent + [time.time()]
            raise HTTPException(401, "Wrong email or password.")
        fails.pop(email, None)
        start_session(con, request, response, row[0])
    return {"name": row[1], "email": email}


@router.get("/me")
def me(request: Request):
    token = request.cookies.get(COOKIE)
    if token:
        with closing(db()) as con:
            row = con.execute("SELECT name,email FROM users JOIN sessions ON users.id=sessions.user_id "
                              "WHERE token=? AND expires>?", (digest(token), time.time())).fetchone()
        if row:
            return {"user": {"name": row[0], "email": row[1]}}
    return {"user": None}


@router.post("/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE)
    if token:
        with closing(db()) as con, con:
            con.execute("DELETE FROM sessions WHERE token=?", (digest(token),))
    response.delete_cookie(COOKIE)
    return {"user": None}

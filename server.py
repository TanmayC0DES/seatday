#!/usr/bin/env python3
"""Seatday demo server with atomic shared seat reservations."""
from __future__ import annotations

import json
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import urllib.error
import urllib.request
import uuid
from contextlib import closing
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
WEB_ROOT = ROOT / "outputs"
DB_PATH = Path(os.environ.get("SEATDAY_DB_PATH", ROOT / "seatday.sqlite3"))
PORT = int(os.environ.get("PORT", "8001"))
ALLOWED_ORIGIN = os.environ.get("SEATDAY_ALLOWED_ORIGIN", "").rstrip("/")
ROWS = set("ABCDEF")
INITIAL_TAKEN = {"A2", "A3", "A9", "B6", "B7", "C1", "C2", "C10", "D5", "D6", "D7", "E3", "E10", "F1", "F11"}
SEAT_RE = re.compile(r"^[A-F](?:[1-9]|1[0-2])$")
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")


def connect() -> sqlite3.Connection:
    db = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA busy_timeout = 10000")
    return db


def initialize() -> None:
    with closing(connect()) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                session_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS bookings (
                id TEXT PRIMARY KEY,
                user_id TEXT REFERENCES users(id),
                show_key TEXT NOT NULL,
                movie_id TEXT NOT NULL,
                movie_title TEXT NOT NULL,
                cinema TEXT NOT NULL,
                show_date TEXT NOT NULL,
                show_time TEXT NOT NULL,
                seats_json TEXT NOT NULL,
                total_cents INTEGER NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reservations (
                show_key TEXT NOT NULL,
                seat_code TEXT NOT NULL,
                booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
                PRIMARY KEY(show_key, seat_code)
            );
            CREATE TABLE IF NOT EXISTS pending_payments (
                order_id TEXT PRIMARY KEY,
                booking_json TEXT NOT NULL,
                amount_paise INTEGER NOT NULL,
                user_id TEXT REFERENCES users(id),
                created_at TEXT NOT NULL
            );
        """)
        for table in ("bookings", "pending_payments"):
            columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
            if "user_id" not in columns:
                db.execute(f"ALTER TABLE {table} ADD COLUMN user_id TEXT REFERENCES users(id)")


def booking_dict(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"], "showKey": row["show_key"], "movieId": row["movie_id"],
        "movieTitle": row["movie_title"], "cinema": row["cinema"], "date": row["show_date"],
        "time": row["show_time"], "seats": json.loads(row["seats_json"]),
        "total": row["total_cents"] / 100, "createdAt": row["created_at"],
    }


def snapshot(show_key: str | None = None, user_id: str | None = None) -> dict:
    with closing(connect()) as db:
        rows = db.execute("SELECT * FROM bookings WHERE user_id=? ORDER BY created_at", (user_id,)).fetchall() if user_id else []
        if show_key:
            reserved = {row[0] for row in db.execute("SELECT seat_code FROM reservations WHERE show_key = ?", (show_key,))}
            taken = sorted(INITIAL_TAKEN | reserved)
        else:
            taken = []
    return {"bookings": [booking_dict(row) for row in rows], "bookedSeats": taken}


class SeatdayHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_ROOT), **kwargs)

    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {fmt % args}")

    def send_json(self, status: int, payload: dict, extra_headers: dict | None = None) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.add_cors_headers()
        for name, value in (extra_headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def add_cors_headers(self) -> None:
        origin = self.headers.get("Origin", "").rstrip("/")
        if ALLOWED_ORIGIN and origin == ALLOWED_ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ALLOWED_ORIGIN)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Credentials", "true")
            self.send_header("Vary", "Origin")

    def do_OPTIONS(self):
        if urlparse(self.path).path not in ("/api/bookings", "/api/payments/order", "/api/payments/verify", "/api/auth/me", "/api/auth/signup", "/api/auth/login", "/api/auth/logout"):
            self.send_json(404, {"error": "Not found"})
            return
        origin = self.headers.get("Origin", "").rstrip("/")
        if not ALLOWED_ORIGIN or origin != ALLOWED_ORIGIN:
            self.send_json(403, {"error": "Origin not allowed"})
            return
        self.send_response(204)
        self.add_cors_headers()
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            body = b"ok"
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if parsed.path == "/api/bookings":
            show_key = parse_qs(parsed.query).get("showKey", [None])[0]
            user = self.current_user()
            self.send_json(200, snapshot(show_key, user["id"] if user else None))
            return
        if parsed.path == "/api/auth/me":
            user = self.current_user()
            self.send_json(200 if user else 401, {"user": user} if user else {"error": "Sign in to see your account."})
            return
        if parsed.path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        if path in ("/api/auth/signup", "/api/auth/login", "/api/auth/logout"):
            if path == "/api/auth/logout":
                self.logout_user()
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length))
                if not isinstance(payload, dict): raise ValueError
            except (ValueError, json.JSONDecodeError):
                self.send_json(400, {"error": "Please enter a valid email and password."})
                return
            if path.endswith("signup"):
                self.create_user(payload)
            else:
                self.login_user(payload)
            return
        if path in ("/api/payments/order", "/api/payments/verify"):
            if not RAZORPAY_KEY_ID or not RAZORPAY_KEY_SECRET:
                self.send_json(503, {"error": "Razorpay test keys are not configured on the booking service yet."})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length))
                if not isinstance(payload, dict): raise ValueError
            except (ValueError, json.JSONDecodeError):
                self.send_json(400, {"error": "Please send valid checkout details."})
                return
            if path.endswith("/order"):
                self.create_payment_order(payload)
            else:
                self.verify_payment(payload)
            return
        if path == "/api/bookings":
            self.send_json(410, {"error": "Bookings are created only after a verified Razorpay payment."})
            return
        if path != "/api/bookings":
            self.send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length))
        except (ValueError, json.JSONDecodeError):
            self.send_json(400, {"error": "Please send a valid booking."})
            return
        seats = payload.get("seats") if isinstance(payload, dict) else None
        show_key = payload.get("showKey") if isinstance(payload, dict) else None
        required = ["movieId", "movieTitle", "cinema", "date", "time", "email", "phone"]
        if not isinstance(show_key, str) or not 1 <= len(show_key) <= 240 or any(not isinstance(payload.get(k), str) or not payload[k].strip() for k in required):
            self.send_json(400, {"error": "Some booking details are missing. Please review and try again."})
            return
        if not isinstance(seats, list) or not 1 <= len(seats) <= 6 or any(not isinstance(s, str) or not SEAT_RE.fullmatch(s) for s in seats) or len(set(seats)) != len(seats):
            self.send_json(400, {"error": "Choose between 1 and 6 valid seats."})
            return
        if INITIAL_TAKEN.intersection(seats):
            self.send_json(409, {"error": "One of those seats is already taken. Please choose another."})
            return
        snack = bool(payload.get("snacks"))
        subtotal = sum(480 if seat.startswith("F") else 360 if seat.startswith("E") else 260 for seat in seats)
        total = subtotal + round(subtotal * .06) + (220 if snack else 0)
        booking_id = f"sd-{uuid.uuid4().hex}"
        created_at = datetime.now(timezone.utc).isoformat()
        try:
            with closing(connect()) as db:
                db.execute("BEGIN IMMEDIATE")
                placeholders = ",".join("?" for _ in seats)
                conflicts = db.execute(
                    f"SELECT seat_code FROM reservations WHERE show_key = ? AND seat_code IN ({placeholders})",
                    [show_key, *seats],
                ).fetchall()
                if conflicts:
                    db.execute("ROLLBACK")
                    self.send_json(409, {"error": "Someone just booked one of those seats. Pick another group, and we’ll hold it for you."})
                    return
                db.execute("""INSERT INTO bookings
                    (id, show_key, movie_id, movie_title, cinema, show_date, show_time, seats_json, total_cents, email, phone, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (booking_id, show_key, payload["movieId"], payload["movieTitle"], payload["cinema"], payload["date"], payload["time"], json.dumps(seats), total, payload["email"], payload["phone"], created_at))
                db.executemany("INSERT INTO reservations(show_key, seat_code, booking_id) VALUES (?, ?, ?)", [(show_key, seat, booking_id) for seat in seats])
                db.execute("COMMIT")
        except sqlite3.IntegrityError:
            self.send_json(409, {"error": "Someone just booked one of those seats. Please choose another."})
            return
        self.send_json(201, {"booking": booking_dict({
            "id": booking_id, "show_key": show_key, "movie_id": payload["movieId"], "movie_title": payload["movieTitle"],
            "cinema": payload["cinema"], "show_date": payload["date"], "show_time": payload["time"],
            "seats_json": json.dumps(seats), "total_cents": total, "created_at": created_at,
        })})

    def razorpay_request(self, method: str, path: str, data: dict) -> dict:
        credentials = f"{RAZORPAY_KEY_ID}:{RAZORPAY_KEY_SECRET}".encode()
        auth = __import__("base64").b64encode(credentials).decode()
        request = urllib.request.Request(
            f"https://api.razorpay.com/v1/{path}",
            data=json.dumps(data).encode() if method == "POST" else None,
            headers={"Authorization": f"Basic {auth}", "Content-Type": "application/json"},
            method=method,
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", "replace")
            print(f"Razorpay API returned {error.code}: {detail[:500]}")
            raise ValueError("Razorpay could not start this payment. Please try again.") from error
        except (urllib.error.URLError, TimeoutError) as error:
            raise ValueError("Razorpay could not be reached. Please try again.") from error

    def cookie_options(self, value: str, max_age: int) -> str:
        secure = self.headers.get("Origin", "").startswith("https://")
        same_site = "None" if secure else "Lax"
        cookie = f"seatday_session={value}; Path=/; HttpOnly; SameSite={same_site}; Max-Age={max_age}"
        return cookie + ("; Secure" if secure else "")

    def current_user(self) -> dict | None:
        authorization = self.headers.get("Authorization", "")
        token = authorization[7:].strip() if authorization.lower().startswith("bearer ") else ""
        if not token:
            token = next((part.strip().split("=", 1)[1] for part in self.headers.get("Cookie", "").split(";") if part.strip().startswith("seatday_session=")), "")
        if not token:
            return None
        session_hash = hashlib.sha256(token.encode()).hexdigest()
        with closing(connect()) as db:
            row = db.execute("SELECT users.id, users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.session_hash=? AND sessions.expires_at>?", (session_hash, datetime.now(timezone.utc).isoformat())).fetchone()
        return {"id": row["id"], "email": row["email"]} if row else None

    def set_user_session(self, user) -> None:
        token = secrets.token_urlsafe(32)
        now = datetime.now(timezone.utc)
        expires_at = datetime.fromtimestamp(now.timestamp() + 60 * 60 * 24 * 30, timezone.utc).isoformat()
        with closing(connect()) as db:
            db.execute("DELETE FROM sessions WHERE expires_at<=?", (now.isoformat(),))
            db.execute("INSERT INTO sessions(session_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)", (hashlib.sha256(token.encode()).hexdigest(), user["id"], expires_at, now.isoformat()))
        self.send_json(200, {"user": {"id": user["id"], "email": user["email"]}, "token": token}, {"Set-Cookie": self.cookie_options(token, 60 * 60 * 24 * 30)})

    @staticmethod
    def password_digest(password: str, salt: bytes) -> str:
        return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 260_000).hex()

    def create_user(self, payload: dict) -> None:
        email, password = payload.get("email"), payload.get("password")
        if not isinstance(email, str) or not re.fullmatch(r"[^\s@]{1,64}@[^\s@.]+(?:\.[^\s@.]+)+", email.strip()) or not isinstance(password, str) or not 8 <= len(password) <= 256:
            self.send_json(400, {"error": "Enter a valid email and a password of at least 8 characters."}); return
        salt = secrets.token_bytes(16)
        user = {"id": f"usr-{uuid.uuid4().hex}", "email": email.strip().lower(), "password_hash": f"pbkdf2_sha256${salt.hex()}${self.password_digest(password, salt)}"}
        try:
            with closing(connect()) as db:
                db.execute("INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)", (user["id"], user["email"], user["password_hash"], datetime.now(timezone.utc).isoformat()))
        except sqlite3.IntegrityError:
            self.send_json(409, {"error": "An account with that email already exists. Sign in instead."}); return
        self.set_user_session(user)

    def login_user(self, payload: dict) -> None:
        email, password = payload.get("email"), payload.get("password")
        if not isinstance(email, str) or not isinstance(password, str):
            self.send_json(400, {"error": "Enter your email and password."}); return
        with closing(connect()) as db:
            user = db.execute("SELECT id,email,password_hash FROM users WHERE email=? COLLATE NOCASE", (email.strip(),)).fetchone()
        valid = False
        if user:
            try:
                _, salt_hex, saved = user["password_hash"].split("$", 2)
                valid = hmac.compare_digest(self.password_digest(password, bytes.fromhex(salt_hex)), saved)
            except (ValueError, TypeError):
                valid = False
        if not valid:
            self.send_json(401, {"error": "That email and password don’t match. Please try again."}); return
        self.set_user_session(user)

    def logout_user(self) -> None:
        authorization = self.headers.get("Authorization", "")
        token = authorization[7:].strip() if authorization.lower().startswith("bearer ") else ""
        if not token:
            token = next((part.strip().split("=", 1)[1] for part in self.headers.get("Cookie", "").split(";") if part.strip().startswith("seatday_session=")), "")
        if token:
            with closing(connect()) as db:
                db.execute("DELETE FROM sessions WHERE session_hash=?", (hashlib.sha256(token.encode()).hexdigest(),))
        self.send_json(200, {"ok": True}, {"Set-Cookie": self.cookie_options("", 0)})

    def create_payment_order(self, payload: dict) -> None:
        booking = payload.get("booking")
        if not isinstance(booking, dict):
            self.send_json(400, {"error": "Booking details are missing."}); return
        seats = booking.get("seats")
        required = ("showKey", "movieId", "movieTitle", "cinema", "date", "time", "email", "phone")
        if any(not isinstance(booking.get(key), str) or not booking[key].strip() for key in required) or not isinstance(seats, list) or not 1 <= len(seats) <= 6 or len(set(seats)) != len(seats) or any(not isinstance(seat, str) or not SEAT_RE.fullmatch(seat) for seat in seats):
            self.send_json(400, {"error": "Some booking details are invalid."}); return
        if INITIAL_TAKEN.intersection(seats):
            self.send_json(409, {"error": "One of those seats is already taken. Please choose another."}); return
        subtotal = sum(480 if seat.startswith("F") else 360 if seat.startswith("E") else 260 for seat in seats)
        amount = subtotal + round(subtotal * .06) + (220 if booking.get("snacks") else 0)
        try:
            with closing(connect()) as db:
                placeholders = ",".join("?" for _ in seats)
                conflict = db.execute(f"SELECT 1 FROM reservations WHERE show_key=? AND seat_code IN ({placeholders})", [booking["showKey"], *seats]).fetchone()
            if conflict:
                self.send_json(409, {"error": "Someone just booked one of those seats. Please choose another."}); return
            order = self.razorpay_request("POST", "orders", {"amount": amount * 100, "currency": "INR", "receipt": f"sd_{uuid.uuid4().hex[:24]}", "notes": {"movie": booking["movieTitle"], "seats": ",".join(seats)}})
            user = self.current_user()
            with closing(connect()) as db:
                db.execute("INSERT INTO pending_payments(order_id, booking_json, amount_paise, user_id, created_at) VALUES(?,?,?,?,?)", (order["id"], json.dumps(booking), amount * 100, user["id"] if user else None, datetime.now(timezone.utc).isoformat()))
            self.send_json(200, {"keyId": RAZORPAY_KEY_ID, "orderId": order["id"], "amount": amount * 100, "currency": "INR"})
        except (ValueError, KeyError) as error:
            self.send_json(502, {"error": str(error) or "Unable to create Razorpay order."})

    def verify_payment(self, payload: dict) -> None:
        order_id, payment_id, signature = (payload.get(key) for key in ("razorpay_order_id", "razorpay_payment_id", "razorpay_signature"))
        if not all(isinstance(value, str) and value for value in (order_id, payment_id, signature)):
            self.send_json(400, {"error": "Razorpay payment details are incomplete."}); return
        expected = hmac.new(RAZORPAY_KEY_SECRET.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            self.send_json(400, {"error": "Razorpay could not verify this payment."}); return
        try:
            payment = self.razorpay_request("GET", f"payments/{payment_id}", {})
        except ValueError as error:
            self.send_json(502, {"error": str(error)}); return
        if payment.get("order_id") != order_id or payment.get("status") != "captured":
            self.send_json(402, {"error": "Payment is not confirmed yet. Please check Razorpay and try again."}); return
        with closing(connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            pending = db.execute("SELECT booking_json, amount_paise, user_id FROM pending_payments WHERE order_id=?", (order_id,)).fetchone()
            if not pending:
                db.execute("ROLLBACK"); self.send_json(404, {"error": "This checkout has expired or was already completed."}); return
            if payment.get("amount") != pending["amount_paise"]:
                db.execute("ROLLBACK"); self.send_json(400, {"error": "The verified payment amount does not match this booking."}); return
            booking = json.loads(pending["booking_json"])
            seats = booking["seats"]
            placeholders = ",".join("?" for _ in seats)
            conflicts = db.execute(f"SELECT seat_code FROM reservations WHERE show_key=? AND seat_code IN ({placeholders})", [booking["showKey"], *seats]).fetchall()
            if conflicts:
                db.execute("ROLLBACK"); self.send_json(409, {"error": "Payment succeeded but those seats have since been taken. Contact support with payment ID " + payment_id}); return
            booking_id = f"sd-{uuid.uuid4().hex}"
            created = datetime.now(timezone.utc).isoformat()
            total = pending["amount_paise"]
            db.execute("INSERT INTO bookings(id,user_id,show_key,movie_id,movie_title,cinema,show_date,show_time,seats_json,total_cents,email,phone,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", (booking_id, pending["user_id"], booking["showKey"], booking["movieId"], booking["movieTitle"], booking["cinema"], booking["date"], booking["time"], json.dumps(seats), total, booking["email"], booking["phone"], created))
            db.executemany("INSERT INTO reservations(show_key,seat_code,booking_id) VALUES(?,?,?)", [(booking["showKey"], seat, booking_id) for seat in seats])
            db.execute("DELETE FROM pending_payments WHERE order_id=?", (order_id,))
            db.execute("COMMIT")
        self.send_json(201, {"booking": {"id": booking_id, "showKey": booking["showKey"], "movieId": booking["movieId"], "movieTitle": booking["movieTitle"], "cinema": booking["cinema"], "date": booking["date"], "time": booking["time"], "seats": seats, "total": total / 100, "createdAt": created}})


if __name__ == "__main__":
    initialize()
    print(f"Seatday is running at http://localhost:{PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), SeatdayHandler).serve_forever()

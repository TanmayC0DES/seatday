#!/usr/bin/env python3
"""Seatday demo server with atomic shared seat reservations."""
from __future__ import annotations

import json
import os
import re
import sqlite3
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


def connect() -> sqlite3.Connection:
    db = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA busy_timeout = 10000")
    return db


def initialize() -> None:
    with closing(connect()) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS bookings (
                id TEXT PRIMARY KEY,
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
        """)


def booking_dict(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"], "showKey": row["show_key"], "movieId": row["movie_id"],
        "movieTitle": row["movie_title"], "cinema": row["cinema"], "date": row["show_date"],
        "time": row["show_time"], "seats": json.loads(row["seats_json"]),
        "total": row["total_cents"] / 100, "createdAt": row["created_at"],
    }


def snapshot(show_key: str | None = None) -> dict:
    with closing(connect()) as db:
        rows = db.execute("SELECT * FROM bookings ORDER BY created_at").fetchall()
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

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.add_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def add_cors_headers(self) -> None:
        origin = self.headers.get("Origin", "").rstrip("/")
        if ALLOWED_ORIGIN and origin == ALLOWED_ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ALLOWED_ORIGIN)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Vary", "Origin")

    def do_OPTIONS(self):
        if urlparse(self.path).path != "/api/bookings":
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
            self.send_json(200, snapshot(show_key))
            return
        if parsed.path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        if urlparse(self.path).path != "/api/bookings":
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


if __name__ == "__main__":
    initialize()
    print(f"Seatday is running at http://localhost:{PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), SeatdayHandler).serve_forever()

# Seatday

A District-inspired cinema seat booking prototype with an accessible seat map, group seat finder, persistent bookings, and server-backed conflict prevention.

## Run the shared booking demo locally

Requires Python 3. From this folder, run:

```sh
python3 server.py
```

Then open <http://localhost:8001>. Bookings are saved in `seatday.sqlite3`. The server uses SQLite transactions and a unique reservation per seat and showtime, so two browsers cannot confirm the same seat. The database file is local and excluded from Git.

The page can also be opened directly from `outputs/index.html`. In that local preview, bookings are saved in the browser and shared between tabs in the same browser. Use the server for shared bookings across devices.

## GitHub Pages

The Pages workflow publishes the static site from `outputs/` whenever a commit is pushed to `main`. Pages can host the interface but cannot run the Python server, so hosted bookings use browser storage on that device. Shared bookings and cross-browser seat conflict prevention are available only when the Python/SQLite server is running. No payment is processed.

For a hosted demo with the existing Python booking API, deploy the repository as one Render web service with `python server.py` as the start command. To keep shared bookings between restarts, attach a persistent disk at `/var/data` and set `SEATDAY_DB_PATH=/var/data/seatday.sqlite3`. Persistent disks require a paid Render web service; Render's free service storage is ephemeral. The app reads Render's `PORT` setting automatically.

## Included

- Clickable seat map with available, booked, selected, and premium states
- Group-size control and best contiguous-seat suggestion
- Group Pick: private, pass-the-phone voting that ranks the shortlist
- Access Fit: combine CC, AD, and ISL needs before choosing a screening
- Four-step animated tour that explains the booking flow in the page
- Finish-by time filter and cinema sorting by price, distance, or first show
- Arrow-key navigation and Enter/Space seat selection
- Persistent booking history and collision handling
- Responsive layout for phone and desktop

Movie, cinema, showtime, and accessibility details are sample data. Confirm access features with the cinema before relying on them; this demo does not take payment.

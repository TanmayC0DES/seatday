# Seatday

A District-inspired cinema seat booking prototype with an accessible seat map, group seat finder, persistent bookings, and server-backed conflict prevention.

## Run the shared booking demo locally

Requires Python 3. From this folder, run:

```sh
python3 server.py
```

Then open <http://localhost:8001>. Bookings are saved in `seatday.sqlite3`. The server uses SQLite transactions and a unique reservation per seat and showtime, so two browsers cannot confirm the same seat. The database file is local and excluded from Git.

The page can also be opened directly from `outputs/index.html`. In that local preview, bookings are saved in the browser and shared between tabs in the same browser. Use the server for shared bookings across devices.

## Hosting layout

The GitHub Pages workflow publishes a static preview from `outputs/`. The planned public setup uses Cloudflare Pages for the frontend and Render for the Python booking API. Cloudflare Pages cannot run the Python server, so the frontend will call the Render API through the URL in `outputs/config.js`.

`render.yaml` defines a free Render web service with `python server.py` as its start command and `/health` as its health check. Set `SEATDAY_ALLOWED_ORIGIN` on Render to the Cloudflare Pages domain so browsers can call the API. Razorpay Test Mode checkout uses `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `SEATDAY_ALLOWED_ORIGIN`. Keep the key secret on Render; the API creates orders and verifies captured payments before creating a seat booking. Use Razorpay Test Mode keys only. Without keys, checkout stays disabled with a clear configuration message.

Seatday sign-in and account creation use the same API. Passwords are stored as salted PBKDF2 hashes; opaque session tokens are stored hashed on the API and kept in the browser for authenticated requests. Verified bookings are associated with the signed-in account; guest bookings remain in that browser. Free Render storage is temporary, so accounts, sessions, and bookings may reset after a restart or sleep.

For uptime monitoring, add the Render service's `/health` URL to UptimeRobot. Its free plan checks every five minutes; those requests may keep a free Render instance active and use its monthly free instance hours. Render free services otherwise sleep after 15 idle minutes. The local SQLite database is excluded from Git.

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

Movie, cinema, showtime, and accessibility details are sample data. Confirm access features with the cinema before relying on them. Razorpay integration is for Test Mode only; do not use live keys for this prototype.

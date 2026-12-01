# TicketX

A movie-ticket booking site for 12 Indian cities. It shows the films actually running, at the real cinemas with their real showtimes, screens and seat classes. Seats are picked on a District / BookMyShow-style seat map, with a 3D view of the auditorium as an option. Built with Next.js 16, React 19, Tailwind CSS 4, framer-motion and React Three Fiber.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Cities

Hyderabad, Bengaluru, Chennai, Mumbai, Delhi NCR, Pune, Kolkata, Kochi, Visakhapatnam, Vijayawada, Guntur and Narasaraopet (including nearby towns such as Chilakaluripet and Sattenapalle). Each city has 7–15 localities to choose from (`src/lib/cities.ts`). "Use my current location" picks the nearest city and sorts cinemas by real distance. The chosen city is kept in a cookie, so the server only sends that city's data.

## Films, cinemas and showtimes

All listings come from District's public movie pages and are snapshotted into `src/data`:

| File | Contents |
| --- | --- |
| `movies.json` | Every film: poster, backdrop, CBFC certificate, runtime, genres, cast with photos, critic scores, official trailer (the Telugu one when there is one) |
| `cities/<city>.json` | That city's top films, every cinema showing them (name, address, coordinates, logo, facilities, cancellation policy) and two days of showtimes: auditorium, format, language, sound tag, and each seat class with its price, seat count and seats free |
| `upcoming.json` | Films releasing soon |

The site keeps this close to real time by itself: when a city is visited and its listings are more than 20 minutes old, it re-runs the snapshot for that city in the background (one at a time), and visitors see the fresh data on their next page. Set `TX_REFRESH_MINUTES` to change the interval, or `TX_AUTO_REFRESH=off` to turn it off. You can also refresh by hand, from the admin dashboard or with:

```bash
node scripts/snapshot.cjs              # all cities + upcoming films
node scripts/snapshot.cjs pune kochi   # just some cities
node scripts/snapshot.cjs --upcoming   # just the upcoming list
```

For dates after the snapshot, each film's busiest listed day is carried forward, and the showtimes page says so. Films that only have advance bookings show their real show dates.

## Booking

- **Seats:** tap seats one by one, up to 10 per booking, all in one seat class. **Best seats** picks the best block of 1–10 seats side by side for you.
- **Seat map (default):** classes are stacked from the dearest at the back to the cheapest at the front, with the screen at the bottom. Each class keeps its listed seat count and price, and exactly the listed number of seats show as sold. Chains don't publish seat-by-seat plans, so row lengths and aisles are laid out from those counts.
- **3D view:**
  - the same plan as a stadium-seated auditorium, with one step per row and amber aisle step lights
  - recliners with footrests, armrests, and rails between classes
  - a curved screen showing the film's backdrop, a stage, acoustic wall panels, a projector beam and exit signs
  - "View from seat" puts the camera at eye height in your seat
- **Checkout:** a demo with promo codes. It collects no payment details. The e-ticket flips to an entry QR, and cancellations refund the ticket amount.

## Admin dashboard

Open `/admin` (there's also a link in the footer) and enter the admin code. The default code is `2718`; to change it, set `ADMIN_CODE` in `.env.local`. The code is checked on the server, sessions last 12 hours, and five wrong codes lock that address out for 10 minutes.

| Tab | What you can do |
| --- | --- |
| Overview | See revenue, tickets sold, bookings today and refunds; revenue by city; top films. Check how fresh each city's listings are and **refresh** one city or all of them (runs the snapshot in the background) |
| Bookings | Search every booking made on the site, filter by city or status, open one to see the customer and payment, **cancel with refund** or restore, and **export a CSV** |
| Films | Edit any film's title, synopsis, certificate, poster, backdrop and trailer; **pin** films to the home carousel; **hide** a film site-wide; boost a film up or down the lists |
| Cinemas | For each city: rename a cinema, add a note for its page, switch cancellation on or off, hide it |
| Shows & prices | Pick a city, film and date to see every show; **change prices** per seat class, hide a show, or **add your own show** with its own seat classes |
| Offers | Create and edit promo codes: flat ₹ or % off (with a cap), minimum tickets, days of the week, before a given hour, first booking only, not on IMAX/4DX; switch them on or off |
| Settings | Seats per booking (default 10), seat-hold time, convenience fee and GST, a **site-wide announcement banner**, and a switch to **pause bookings** |

Changes take effect for everyone once you press **Save changes**. They are stored in `store/overrides.json`. Bookings go to `store/bookings.json`, so a seat booked by one person shows as sold to everyone and can't be double-booked. The `store/` folder is not committed. It works when you run the site yourself (`npm run dev` / `npm start`). A serverless host would need a database instead of files.

## Motion

- **Home carousel:** posters on a 3D arc with floor reflections.
- **Poster cards:** tilt toward the cursor (mouse devices only).
- **Page transitions:** React `<ViewTransition>` morphs posters into the movie page and slides on navigation.

TicketX is not affiliated with District or BookMyShow.

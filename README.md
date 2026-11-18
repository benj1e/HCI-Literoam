# LiteRoam

A simple browser-based place discovery prototype built with HTML, CSS and vanilla JavaScript.

## 1. Add your API key

Open `app.js` and replace:

```js
GOOGLE_MAPS_API_KEY: "PASTE_YOUR_GOOGLE_MAPS_API_KEY_HERE",
```

with your Google Maps Platform API key.

In Google Cloud Console:
1. Create or select a project.
2. Enable **Maps JavaScript API**.
3. Enable **Places API (New)**.
4. Attach a billing account (Google requires billing for these APIs).
5. Create an API key.
6. Restrict the key to the **Maps JavaScript API** and **Places API**.
7. Under website/application restrictions, allow your local development origin and deployed domain.

Do not commit a production key to a public Git repository. A browser key is visible to users, so protect it with HTTP referrer and API restrictions. For a public production app, consider a small backend/proxy for sensitive operations and quota controls.

## 2. Run the app

Do not open `index.html` as a `file://` URL. Serve the folder over localhost.

With Python installed, open a terminal in this folder and run:

```bash
python -m http.server 8000
```

Then visit:

```text
http://localhost:8000
```

You can also use VS Code Live Server.

## 3. APIs and services

- **Google Maps JavaScript API + Places API (New):** place search, place details, photos, ratings, review snippets, opening hours, website and phone.
- **Nominatim:** converts typed locations into coordinates and supports reverse geocoding for the current-location button.
- **Leaflet + OpenStreetMap tiles:** interactive map and markers.

Google Places photos, reviews and place content are subject to Google's attribution, display, caching and usage requirements. This prototype displays the Google-provided content with a provider attribution note. Review/photo availability varies by place.

Nominatim's public service is rate-limited and intended for modest use. Do not use it as a high-volume production geocoder; use a hosted geocoding provider if the project grows. Follow the OpenStreetMap tile usage policy and attribution requirements.

## 4. Current prototype scope

- Location search and current-location lookup.
- All / Eat / Visit / Do categories.
- 500 m to 10 km search radius.
- Nearby results sorted by distance.
- Place cards with photos, star ratings and review counts when available.
- Leaflet map with clickable markers and radius circle.
- Place details with available reviews, hours, website, phone and Google Maps directions.
- Responsive desktop/mobile layout.
- Loading, empty, and error states.

## 5. Notes

- The Google Places API may return up to 20 results per nearby search in this prototype.
- Category coverage depends on Google's supported place types. Adjust `CATEGORY_TYPES` in `app.js` if you want to change the category definitions.
- The app currently uses Google's place data as the discovery source. The map itself uses Leaflet/OpenStreetMap.
- This is a client-side HCI prototype, not a hardened production service. API key restrictions and quota limits are important.

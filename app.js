/*
 * LiteRoam — browser-only prototype
 * 1) Add your Google Maps Platform browser key below.
 * 2) Enable Maps JavaScript API and Places API (New), and enable billing.
 * 3) Restrict the key to your local development origin / deployed domain.
 *
 * Google Places is used for photos, ratings, reviews and place details.
 * Nominatim is used for text geocoding. Leaflet + OSM render the map.
 */

const CONFIG = {
  GOOGLE_MAPS_API_KEY: "AIzaSyBn16Hr_hjxzPUQMn99dDVEIID9M7EKxUc",
  GEOAPIFY_API_KEY: "8e25cbaf28d748e0b70a5b2a73c8238a",
  DEFAULT_LOCATION: "Wolfville, Nova Scotia, Canada",
  MAX_RESULTS: 20,
};

const CATEGORY_TYPES = {
  all: null,
  eat: [
    "restaurant",
    "cafe",
    "bakery",
    "bar",
    "meal_takeaway",
    "meal_delivery",
  ],
  visit: [
    "museum",
    "art_gallery",
    "historical_landmark",
    "tourist_attraction",
    "church",
    "zoo",
    "aquarium",
  ],
  do: [
    "park",
    "national_park",
    "garden",
    "movie_theater",
    "performing_arts_theater",
    "bowling_alley",
    "campground",
    "hiking_area",
    "sports_complex",
  ],
};

const state = {
  category: "all",
  center: null,
  places: [],
  markers: new Map(),
  selectedId: null,
  map: null,
  markerLayer: null,
  radiusCircle: null,
  googleReady: false,
};

const photoRequests = new WeakMap();
const $ = (selector) => document.querySelector(selector);
const locationInput = $("#location-input");
const radiusInput = $("#radius-input");
const radiusValue = $("#radius-value");
const searchButton = $("#search-button");
const statusBox = $("#status");
const resultsList = $("#results-list");
const dialog = $("#place-dialog");

function setStatus(title, message, type = "info") {
  statusBox.className = `status-card ${type}`;
  const icon = type === "error" ? "!" : type === "loading" ? "…" : "⌖";
  statusBox.innerHTML = `<div class="status-icon">${icon}</div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p>`;
  statusBox.hidden = false;
}

function escapeHtml(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[char],
  );
}

function placeName(place, fallback = "Place") {
  const displayName = place.displayName;
  const name =
    typeof displayName === "string" ? displayName : displayName?.text;
  return typeof name === "string" && name.trim() ? name : fallback;
}

function formatDistance(metres) {
  if (!Number.isFinite(metres)) return "";
  return metres < 1000
    ? `${Math.round(metres)} m away`
    : `${(metres / 1000).toFixed(1)} km away`;
}

function distanceBetween(a, b) {
  const R = 6371000;
  const rad = (n) => (n * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function categoryLabel(place) {
  const displayType = place.primaryTypeDisplayName;
  const type =
    (typeof displayType === "string" ? displayType : displayType?.text) ||
    place.primaryType ||
    "";
  if (CATEGORY_TYPES.eat.includes(place.primaryType)) return "Eat";
  if (CATEGORY_TYPES.visit.includes(place.primaryType)) return "Visit";
  if (CATEGORY_TYPES.do.includes(place.primaryType)) return "Do";
  return type || "Place";
}

function getStaticMapUrl(place, { width = 720, height = 360, zoom = 16 } = {}) {
  if (!CONFIG.GEOAPIFY_API_KEY) {
    console.warn("Add your Geoapify API key in app.js.");
    return "assets/placeholder.svg";
  }

  const location = place.location;

  if (!location) return "assets/placeholder.svg";

  const lat =
    typeof location.lat === "function" ? location.lat() : location.lat;

  const lng =
    typeof location.lng === "function" ? location.lng() : location.lng;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return "assets/placeholder.svg";
  }

  const url = new URL("https://maps.geoapify.com/v1/staticmap");

  url.search = new URLSearchParams({
    style: "osm-bright",
    width: String(width),
    height: String(height),
    center: `lonlat:${lng},${lat}`,
    zoom: String(zoom),
    marker: `lonlat:${lng},${lat};type:material;color:#52785c;size:large`,
    format: "jpeg",
    apiKey: CONFIG.GEOAPIFY_API_KEY,
  }).toString();

  return url.toString();
}

function usePhotoFallback(image) {
  image.addEventListener("error", () => {
    if (image.dataset.fallbackApplied) return;
    image.dataset.fallbackApplied = "true";
    image.src = "assets/placeholder.svg";
  });
}

function loadGooglePlaces() {
  return new Promise((resolve, reject) => {
    if (window.google?.maps?.places?.Place) {
      state.googleReady = true;
      resolve();
      return;
    }
    if (
      !CONFIG.GOOGLE_MAPS_API_KEY ||
      CONFIG.GOOGLE_MAPS_API_KEY.includes("PASTE_YOUR")
    ) {
      reject(
        new Error("Add your Google Maps API key in app.js before searching."),
      );
      return;
    }
    window.__liteRoamGoogleLoaded = () => {
      state.googleReady = true;
      resolve();
    };
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(CONFIG.GOOGLE_MAPS_API_KEY)}&libraries=places&loading=async&callback=__liteRoamGoogleLoaded&v=weekly`;
    script.async = true;
    script.defer = true;
    script.onerror = () =>
      reject(
        new Error(
          "Google Maps could not load. Check your API key, enabled APIs, billing, and key restrictions.",
        ),
      );
    document.head.appendChild(script);
  });
}

async function geocodeLocation(query) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({ q: query, format: "jsonv2", limit: "1" });
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok)
    throw new Error(
      "Location search is temporarily unavailable. Please try again.",
    );
  const matches = await response.json();
  if (!matches.length)
    throw new Error(
      "We couldn't find that location. Try a town, city, or more specific address.",
    );
  return {
    lat: Number(matches[0].lat),
    lng: Number(matches[0].lon),
    label: matches[0].display_name,
  };
}

function initMap(center) {
  if (!state.map) {
    state.map = L.map("map", { scrollWheelZoom: false }).setView(
      [center.lat, center.lng],
      14,
    );
    const mapElement = state.map.getContainer();
    mapElement.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey || event.deltaY === 0) return;
        event.preventDefault();
        const bounds = mapElement.getBoundingClientRect();
        const point = L.point(
          event.clientX - bounds.left,
          event.clientY - bounds.top,
        );
        state.map.setZoomAround(
          point,
          state.map.getZoom() + (event.deltaY < 0 ? 1 : -1),
        );
      },
      { passive: false },
    );
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(state.map);
    state.markerLayer = L.layerGroup().addTo(state.map);
  } else {
    state.map.setView([center.lat, center.lng], 14);
  }
  setTimeout(() => state.map.invalidateSize(), 100);
}

function updateMap(center, radius, places) {
  initMap(center);
  state.markerLayer.clearLayers();
  state.markers.clear();
  if (state.radiusCircle) state.map.removeLayer(state.radiusCircle);
  state.radiusCircle = L.circle([center.lat, center.lng], {
    radius,
    color: "#52785c",
    weight: 1,
    fillColor: "#8eae91",
    fillOpacity: 0.08,
  }).addTo(state.map);

  const bounds = L.latLngBounds([[center.lat, center.lng]]);
  places.forEach((place, index) => {
    if (!place.location) return;
    const latLng = [place.location.lat(), place.location.lng()];
    const marker = L.marker(latLng).bindPopup(
      `<strong>${escapeHtml(placeName(place))}</strong><br>${escapeHtml(place.formattedAddress || "")}`,
    );
    marker.addTo(state.markerLayer);
    marker.on("click", () => selectPlace(place.id));
    state.markers.set(place.id, marker);
    bounds.extend(latLng);
  });
  if (places.length) state.map.fitBounds(bounds.pad(0.15), { maxZoom: 15 });
  else state.map.setView([center.lat, center.lng], 14);
}

async function findPlaces(center, radius) {
  const fields = [
    "id",
    "displayName",
    "formattedAddress",
    "location",
    "rating",
    "userRatingCount",
    "reviews",
    "regularOpeningHours",
    "websiteURI",
    "nationalPhoneNumber",
    "googleMapsURI",
    "primaryType",
    "primaryTypeDisplayName",
    "businessStatus",
  ];
  const request = {
    fields,
    locationRestriction: {
      center: { lat: center.lat, lng: center.lng },
      radius,
    },
    maxResultCount: CONFIG.MAX_RESULTS,
    rankPreference: google.maps.places.SearchNearbyRankPreference.DISTANCE,
  };
  const types = CATEGORY_TYPES[state.category];
  if (types) request.includedTypes = types;

  const { places = [] } = await google.maps.places.Place.searchNearby(request);
  console.log("Places returned:", places.length);

  places.forEach((place) => {
    console.log({
      name: place.displayName,
      photos: place.photos?.length,
      firstPhoto: place.photos?.[0],
      photoURL: place.photos?.[0]?.getURI?.({ maxWidth: 400 }),
    });
  });
  return places
    .filter((place) => place.location)
    .map((place) => {
      place._distance = distanceBetween(center, {
        lat: place.location.lat(),
        lng: place.location.lng(),
      });
      return place;
    })
    .sort((a, b) => a._distance - b._distance);
}

function renderPlaces(places) {
  if (photoObserver) photoObserver.disconnect();
  resultsList.innerHTML = "";
  if (!places.length) {
    setStatus(
      "No places found",
      "Try a larger search radius or a different category.",
    );
    return;
  }
  statusBox.hidden = true;
  places.forEach((place) => {
    const name = placeName(place, "Unnamed place");
    const rating = Number.isFinite(place.rating)
      ? `
      <span class="stars" aria-label="${place.rating} out of 5 stars">★</span>
      <strong>${place.rating.toFixed(1)}</strong>
      <span class="review-count">(${(place.userRatingCount || 0).toLocaleString()} reviews)</span>`
      : `<span class="review-count">No rating available</span>`;
    const card = document.createElement("article");
    card.className = "place-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `View details for ${name}`);
    card.dataset.placeId = place.id;
    card.innerHTML = `
      <img class="place-photo" src="assets/placeholder.svg" alt="" loading="lazy">
      <div class="place-info">
        <span class="place-category">${escapeHtml(categoryLabel(place))}</span>
        <h3 class="place-name">${escapeHtml(name)}</h3>
        <div class="rating-line">${rating}</div>
        <p class="place-address">${escapeHtml(place.formattedAddress || "Address unavailable")}</p>
        <span class="place-distance">${formatDistance(place._distance)} · View details ↗</span>
      </div>`;
    const image = card.querySelector(".place-photo");

    image.alt = `Map showing the location of ${name}`;
    usePhotoFallback(image);

    image.src = getStaticMapUrl(place, {
      width: 720,
      height: 360,
      zoom: 16,
    });
    card.addEventListener("click", () => selectPlace(place.id));
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectPlace(place.id);
      }
    });
    resultsList.appendChild(card);
  });
}

const photoObserver =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            photoObserver.unobserve(entry.target);
            const place = state.places.find(
              (item) => item.id === entry.target.dataset.placeId,
            );
            if (place)
              loadPlacePhoto(
                place,
                entry.target,
                Number(entry.target.dataset.photoWidth),
              );
          });
        },
        { rootMargin: "200px" },
      )
    : null;

function selectPlace(id) {
  const place = state.places.find((item) => item.id === id);
  if (!place) return;
  state.selectedId = id;
  document.querySelectorAll(".place-card").forEach((card) => {
    card.classList.toggle("selected", card.dataset.placeId === id);
  });
  const marker = state.markers.get(id);
  if (marker) {
    state.map.panTo(marker.getLatLng());
    marker.openPopup();
  }
  showPlaceDetails(place);
}

function showPlaceDetails(place) {
  const name = placeName(place, "Place details");
  const rating = Number.isFinite(place.rating)
    ? `<div class="rating-line"><span class="stars">★★★★★</span><strong>${place.rating.toFixed(1)}</strong><span class="review-count">${(place.userRatingCount || 0).toLocaleString()} Google ratings</span></div>`
    : `<span class="review-count">No rating available</span>`;
  const links = [
    place.googleMapsURI
      ? `<a class="dialog-link" href="${escapeHtml(place.googleMapsURI)}" target="_blank" rel="noopener">Open in Google Maps ↗</a>`
      : "",
    place.websiteURI
      ? `<a class="dialog-link secondary" href="${escapeHtml(place.websiteURI)}" target="_blank" rel="noopener">Website ↗</a>`
      : "",
    place.nationalPhoneNumber
      ? `<a class="dialog-link secondary" href="tel:${escapeHtml(place.nationalPhoneNumber)}">Call</a>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const hours = place.regularOpeningHours?.weekdayDescriptions?.length
    ? `<div class="dialog-section"><h3>Opening hours</h3><div class="hours">${place.regularOpeningHours.weekdayDescriptions.map((line) => escapeHtml(line)).join("<br>")}</div></div>`
    : "";

  const reviews = (place.reviews || [])
    .slice(0, 3)
    .map(
      (review) => `
    <div class="review">
      <div class="review-head"><span>${
        review.authorAttribution?.uri
          ? `<a href="${escapeHtml(review.authorAttribution.uri)}" target="_blank" rel="noopener">${escapeHtml(review.authorAttribution.displayName || "Google user")}</a>`
          : escapeHtml(review.authorAttribution?.displayName || "Google user")
      }</span><span class="stars">${"★".repeat(Math.max(0, Math.min(5, Math.round(review.rating || 0))))}</span></div>
      <p class="review-text">${escapeHtml(typeof review.text === "string" ? review.text : review.text?.text || review.originalText?.text || "No written review.")}</p>
      <div class="review-meta">${escapeHtml(review.relativePublishTimeDescription || "")}</div>
    </div>`,
    )
    .join("");

  $("#dialog-content").innerHTML = `
    <img class="dialog-hero" src="assets/placeholder.svg" alt="Photo of ${escapeHtml(name)}">
    <div class="dialog-body">
      <span class="place-category">${escapeHtml(categoryLabel(place))}</span>
      <h2>${escapeHtml(name)}</h2>
      ${rating}
      <p class="dialog-address">${escapeHtml(place.formattedAddress || "Address unavailable")}<br>${formatDistance(place._distance)}</p>
      <div class="dialog-actions">${links}</div>
      ${hours}
      <div class="dialog-section"><h3>Reviews</h3>${reviews || '<p class="review-text">No written reviews are available for this place.</p>'}
      <p class="photo-credit">Place information, photos and reviews provided by Google. Review content is displayed subject to Google Places attribution requirements.</p></div>
    </div>`;
  const image = $("#dialog-content .dialog-hero");

  image.alt = `Map showing the location of ${name}`;
  usePhotoFallback(image);

  image.src = getStaticMapUrl(place, {
    width: 1200,
    height: 600,
    zoom: 17,
  });
  dialog.showModal();
}

async function runSearch() {
  const query = locationInput.value.trim();
  if (!query) {
    locationInput.focus();
    setStatus(
      "Add a location",
      "Enter a town, city, or address to start searching.",
      "error",
    );
    return;
  }
  searchButton.disabled = true;
  searchButton.querySelector("span").textContent = "Searching…";
  $("#results-title").textContent = "Finding places";
  $("#results-subtitle").textContent =
    "Searching around your selected location.";
  $("#results-count").textContent = "";
  setStatus("Finding places nearby", "This may take a few seconds.", "loading");

  try {
    await loadGooglePlaces();
    const center = await geocodeLocation(query);
    state.center = center;
    const radius = Number(radiusInput.value);
    const places = await findPlaces(center, radius);
    state.places = places;
    renderPlaces(places);
    updateMap(center, radius, places);
    $("#results-title").textContent = `Places near ${query}`;
    $("#results-subtitle").textContent =
      `${state.category === "all" ? "All categories" : state.category[0].toUpperCase() + state.category.slice(1)} · Within ${radius >= 1000 ? `${radius / 1000} km` : `${radius} m`}`;
    $("#results-count").textContent =
      `${places.length} ${places.length === 1 ? "place" : "places"} found`;
    $("#map-label").textContent = center.label.split(",").slice(0, 2).join(",");
  } catch (error) {
    console.error(error);
    setStatus(
      "We couldn't complete that search",
      error.message || "Please check your connection and try again.",
      "error",
    );
    $("#results-title").textContent = "Places to explore";
    $("#results-subtitle").textContent =
      "Check the search details and try again.";
    resultsList.innerHTML = "";
  } finally {
    searchButton.disabled = false;
    searchButton.querySelector("span").textContent = "Explore places";
  }
}

$("#search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  runSearch();
});

document.querySelectorAll(".category").forEach((button) => {
  button.addEventListener("click", () => {
    state.category = button.dataset.category;
    document.querySelectorAll(".category").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
  });
});

radiusInput.addEventListener("input", () => {
  const value = Number(radiusInput.value);
  radiusValue.textContent = value >= 1000 ? `${value / 1000} km` : `${value} m`;
});

$("#use-location").addEventListener("click", () => {
  if (!navigator.geolocation) {
    setStatus(
      "Location unavailable",
      "Your browser does not support location access.",
      "error",
    );
    return;
  }
  $("#use-location").disabled = true;
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      try {
        const { latitude, longitude } = position.coords;
        const reverseUrl = new URL(
          "https://nominatim.openstreetmap.org/reverse",
        );
        reverseUrl.search = new URLSearchParams({
          lat: latitude,
          lon: longitude,
          format: "jsonv2",
        });
        const response = await fetch(reverseUrl);
        const data = await response.json();
        locationInput.value =
          data.display_name ||
          `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
        runSearch();
      } catch {
        locationInput.value = `${position.coords.latitude}, ${position.coords.longitude}`;
        runSearch();
      } finally {
        $("#use-location").disabled = false;
      }
    },
    (error) => {
      const message =
        error.code === 1
          ? "Location permission was denied. You can enter a location manually."
          : "We couldn't retrieve your location. Please enter it manually.";
      setStatus("Couldn't access your location", message, "error");
      $("#use-location").disabled = false;
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
  );
});

$("#dialog-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

locationInput.value = CONFIG.DEFAULT_LOCATION;

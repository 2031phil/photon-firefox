import { getNextImageData } from "../utils/storage.js";

// ─── Constants ────────────────────────────────────────────────────────────────

const FALLBACK_IMAGE_URL = browser.runtime.getURL("assets/fallback/fallback.jpg");
const DOWNLOAD_BASE_URL = "https://philips-photo-collection.vercel.app/?photo=";

// ─── DOM References ───────────────────────────────────────────────────────────

const image = document.querySelector(".image");
const offlineContainer = document.querySelector(".offline-container");
const lowerContainer = document.querySelector(".lower-container");
const countryShapeEl = document.querySelector(".country-shape");
const countryNameEl = document.querySelector(".country-name");
const downloadButton = document.querySelector(".download-button");
const timeContainer = document.getElementById("timeContainer");
const uiContainer = document.getElementById("uiContainer");
const dateEl = document.getElementById("date");
const colonEl = document.getElementById("colon");

// Clock digit elements grouped for convenience
const digitEls = {
  h1: document.getElementById("hour1"),
  h2: document.getElementById("hour2"),
  m1: document.getElementById("minute1"),
  m2: document.getElementById("minute2")
};

// ─── Utilities ────────────────────────────────────────────────────────────────

/**
 * Capitalizes each word in a string, with a special case for "USA".
 */
const capitalize = (text) =>
  typeof text === "string"
    ? text.toLowerCase() === "usa"
      ? "USA"
      : text
        .split(" ")
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")
    : text;

// ─── Clock ────────────────────────────────────────────────────────────────────

// In-memory cache to avoid redundant fetches for digit SVGs
const digitSvgCache = new Map();

/**
 * Fetches and caches an SVG string for a given clock digit (0–9 or "colon").
 */
async function loadDigitSvg(digit) {
  if (digitSvgCache.has(digit)) {
    return digitSvgCache.get(digit);
  }

  const url = browser.runtime.getURL(`assets/digits/${digit}.svg`);
  const res = await fetch(url);
  const svgText = await res.text();

  digitSvgCache.set(digit, svgText);
  return svgText;
}

/**
 * Updates all clock digit elements to reflect the current time (HH:MM).
 */
async function updateClockDigits() {
  const now = new Date();
  const hours = now.getHours().toString().padStart(2, "0");
  const minutes = now.getMinutes().toString().padStart(2, "0");

  if (!digitEls.h1) return;

  const mappings = [
    [digitEls.h1, hours[0]],
    [digitEls.h2, hours[1]],
    [colonEl, "colon"],
    [digitEls.m1, minutes[0]],
    [digitEls.m2, minutes[1]]
  ];

  const parser = new DOMParser();

  for (const [el, value] of mappings) {
    const svgString = await loadDigitSvg(value);
    const doc = parser.parseFromString(svgString, "image/svg+xml");
    const svg = doc.documentElement;
    el.replaceChildren(svg);
  }
}

/**
 * Updates the date element to display the current day (e.g. "Monday, January 1").
 */
function updateDate() {
  const formatter = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric"
  });

  dateEl.textContent = formatter.format(new Date());
}

/**
 * Starts the clock, syncing the update interval to the start of the next minute.
 */
function startClock() {
  updateClockDigits();

  const now = new Date();
  const delay = (60 - now.getSeconds()) * 1000 - now.getMilliseconds();

  // Wait until the next minute boundary, then tick every 60 seconds
  setTimeout(() => {
    updateClockDigits();
    setInterval(updateClockDigits, 60 * 1000);
  }, delay);
}

// ─── Background Image ─────────────────────────────────────────────────────────

/**
 * Loads a background image and fades it in once ready.
 * Falls back to a local image if the URL fails to load.
 */
function setBackgroundWithFade(url) {
  const img = new Image();

  img.onload = () => {
    image.classList.remove("image-loaded");
    image.src = url;
    image.classList.add("image-loaded");
    enablePanEffect(image);
  };

  img.onerror = () => {
    image.src = FALLBACK_IMAGE_URL;
    image.classList.add("image-loaded");
  };

  img.src = url;
}

/**
 * Attaches a subtle parallax pan effect to the background image on mouse move.
 * Skips the effect if the user prefers reduced motion.
 */
function enablePanEffect(image, scale = 1.01) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function onMouseMove(e) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const maxX = ((vw * scale) - vw) / 2;
    const maxY = ((vh * scale) - vh) / 2;

    const nx = (e.clientX / vw) * 2 - 1;
    const ny = (e.clientY / vh) * 2 - 1;

    const tx = clamp(-nx * maxX, -maxX, maxX);
    const ty = clamp(-ny * maxY, -maxY, maxY);

    image.style.transform = `scale(${scale}) translate(${tx}px, ${ty}px)`;
  }

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseleave", () => {
    image.style.transform = `scale(${scale}) translate(0, 0)`;
  });
}

// ─── Country Display ──────────────────────────────────────────────────────────

/**
 * Fetches an SVG country shape from the API and injects it into the DOM.
 * Returns true on success, false on failure.
 */
async function loadCountryShape(country) {
  try {
    const res = await fetch(
      `https://philips-photo-collection.vercel.app/api/country-shapes?country=${country}`
    );

    if (!res.ok) return false;

    const svgString = await res.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, "image/svg+xml");
    const svg = doc.documentElement;
    countryShapeEl.replaceChildren(svg);

    return true;
  } catch {
    return false;
  }
}

/**
 * Displays the country name and shape for the current photo's metadata.
 * Also sets the download button href based on the photo's filename.
 */
async function displayCountry(metadata) {
  countryShapeEl.replaceChildren();
  countryNameEl.textContent = "";

  if (!metadata || !metadata.country) return;

  const country = metadata.country;
  const shapeLoaded = await loadCountryShape(country);

  if (!shapeLoaded) return;

  countryNameEl.textContent = capitalize(country);

  if (metadata.filename) {
    const photoId = metadata.filename.split("_")[0];
    downloadButton.href = `${DOWNLOAD_BASE_URL}${photoId}`;
  }

  lowerContainer.classList.add("visible");
}

// ─── Settings ─────────────────────────────────────────────────────────────────

/**
 * Applies user settings to show/hide the clock and UI containers.
 */
function applySettings(settings) {
  if (timeContainer) {
    timeContainer.style.display = settings.showTime ? "" : "none";
  }

  if (uiContainer) {
    uiContainer.style.display = settings.showUI ? "" : "none";
  }
}

// ─── Offline State ────────────────────────────────────────────────────────────

/**
 * Shows or hides the offline banner based on the current network status.
 */
function updateOfflineUI() {
  offlineContainer.style.display = navigator.onLine ? "none" : "flex";
}

// ─── DB Tab Tracking Sync ──────────────────────────────────────────────────────

/**
 * Defines the current date so all users align
 */
function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Tracks opened tabs locally
 */
async function trackTabOpen() {
  const today = getTodayKey();

  const {
    dailyCount = {},
    lastSyncDate = null
  } = await browser.storage.local.get([
    "dailyCount",
    "lastSyncDate"
  ]);

  // Increment today
  dailyCount[today] = (dailyCount[today] || 0) + 1;

  await browser.storage.local.set({ dailyCount });

  // Decide whether to sync
  maybeSync(dailyCount, lastSyncDate);
}

/**
 * Determines syncing prerequisits
 */
async function maybeSync(dailyCount, lastSyncDate) {
  const today = getTodayKey();
  const countToday = dailyCount[today] || 0;

  const shouldSync =
    lastSyncDate !== today ||
    countToday >= 20;

  if (!shouldSync) return;

  await syncToServer(dailyCount);
}

/**
 * Sends aggregated data to API
 */
async function syncToServer(dailyCount) {
  try {
    await fetch("https://philips-photo-collection.vercel.app/api/track-tabs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "firefox",
        days: dailyCount
      })
    });

    // Clear after successful sync
    await browser.storage.local.set({
      dailyCount: {},
      lastSyncDate: getTodayKey()
    });
  } catch {
    // Fail silently — retry next tab
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  // Reflect initial network state
  updateOfflineUI();
  window.addEventListener("online", updateOfflineUI);
  window.addEventListener("offline", updateOfflineUI);

  // Load and apply stored settings, and watch for future changes
  browser.storage.local.get({ showTime: true, showUI: true }, applySettings);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    browser.storage.local.get({ showTime: true, showUI: true }, applySettings);
  });

  // Start clock and date
  startClock();
  updateDate();

  //Start tab tracking
  trackTabOpen();

  // Fetch and display the background image + country info
  const imageData = await getNextImageData();
  setBackgroundWithFade(imageData.url);
  displayCountry(imageData.metadata);
}

init();
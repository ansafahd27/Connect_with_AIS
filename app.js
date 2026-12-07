/*
 * ONE-TIME SETUP:
 * Publish the Events worksheet in Google Sheets as CSV, then paste its
 * published CSV URL below. Keep the spreadsheet public-read only.
 */
const EVENTS_CSV_URL =
  "https://script.google.com/macros/s/AKfycbwsdUn6I9cMK8WM3dHNYtVWPlBtaaZf3hCgXjmVWOv9-FNTu1nEFXUlCoPuSVagHjch/exec";
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const upcomingContainer = document.getElementById("upcomingEvents");
const homeView = document.getElementById("homeView");
const eventDetailView = document.getElementById("eventDetailView");
const refreshButton = document.getElementById("refreshBtn");
let loadedEvents = [];

function parseCSV(text) {
  const rows = [];
  let row = [],
    value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i],
      next = text[i + 1];
    if (c === '"' && quoted && next === '"') {
      value += '"';
      i++;
    } else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && next === "\n") i++;
      row.push(value);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  row.push(value);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  if (!rows.length) return [];
  const headers = rows.shift().map((h) =>
    h
      .trim()
      .toLowerCase()
      .replace(/^\uFEFF/, ""),
  );
  return rows.map((cells) =>
    Object.fromEntries(
      headers.map((h, i) => [h, (cells[i] || "").trim()]),
    ),
  );
}

function safeUrl(value) {
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
}
function driveImageUrl(value) {
  const url = safeUrl(value);
  if (!url) return "";
  const m = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
  if (m)
    return "https://lh3.googleusercontent.com/d/" + m[1] + "=w600-rw";
  const m2 = url.match(/[?&]id=([^&#]+)/);
  if (m2 && url.includes("drive.google.com"))
    return "https://lh3.googleusercontent.com/d/" + m2[1] + "=w600-rw";
  return url;
}
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function formatDate(value) {
  if (!value) return "";
  const d = new Date(
    value + (/^\d{4}-\d{2}-\d{2}$/.test(value) ? "T00:00:00" : ""),
  );
  return Number.isNaN(d.getTime())
    ? value
    : new Intl.DateTimeFormat("en-LK", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(d);
}
function eventCard(event, index) {
  const card = make("article", "event-card");
  const poster = driveImageUrl(event.poster_url);
  if (poster) {
    const img = document.createElement("img");
    img.className = "event-poster";
    img.src = poster;
    img.width = 800;
    img.height = 800;
    img.alt = (event.title || "AIS event") + " poster";
    if (index === 0) img.fetchPriority = "high";
    else img.loading = "lazy";
    img.onerror = () => img.remove();
    card.appendChild(img);
  }
  const content = make("div", "event-content");
  const top = make("div", "event-top");
  const status = (event.status || "Upcoming").trim().toLowerCase();
  const date = formatDate(event.date);
  if (date) top.appendChild(make("span", "event-date", date));
  const isConcluded = status === "concluded" || status === "completed";
  const badge = make(
    "span",
    "status" +
      (status === "ongoing"
        ? " ongoing"
        : isConcluded
          ? " concluded"
          : ""),
    status.replace(/^./, (s) => s.toUpperCase()),
  );
  top.appendChild(badge);
  content.appendChild(top);
  content.appendChild(
    make("h3", "event-title", event.title || "AIS Event"),
  );
  if (event.description)
    content.appendChild(
      make("p", "event-description", event.description),
    );
  const viewMoreBtn = make("button", "event-view-more", "View details");
  viewMoreBtn.type = "button";
  viewMoreBtn.addEventListener("click", () => {
    location.hash = "event-" + index;
  });
  content.appendChild(viewMoreBtn);
  const actions = make("div", "event-actions");
  const registration = safeUrl(event.registration_url);
  if (registration) {
    const link = make(
      "a",
      "event-button",
      isConcluded ? "View event" : "Register / Learn more",
    );
    link.href = registration;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    actions.appendChild(link);
  }

  if (actions.childElementCount) content.appendChild(actions);
  card.appendChild(content);

  const mobileBar = make("div", "event-mobile-bar");
  mobileBar.appendChild(badge.cloneNode(true));
  const mobileViewMoreBtn = make("button", "event-view-more", "View details");
  mobileViewMoreBtn.type = "button";
  mobileViewMoreBtn.addEventListener("click", () => {
    location.hash = "event-" + index;
  });
  mobileBar.appendChild(mobileViewMoreBtn);
  card.appendChild(mobileBar);

  return card;
}

function showHomeView() {
  eventDetailView.hidden = true;
  homeView.hidden = false;
}

function showEventDetail(index) {
  const event = loadedEvents[index];
  if (!event) {
    showHomeView();
    return;
  }
  eventDetailView.replaceChildren();

  const backBtn = make("button", "back-btn");
  backBtn.type = "button";
  backBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg><span>Back to Home</span>';
  backBtn.addEventListener("click", () => {
    if (location.hash.startsWith("#event-")) location.hash = "";
    else showHomeView();
  });
  eventDetailView.appendChild(backBtn);

  const card = make("article", "detail-card");
  const poster = driveImageUrl(event.poster_url);
  if (poster) {
    const img = document.createElement("img");
    img.className = "detail-poster shimmer";
    img.src = poster;
    img.alt = (event.title || "AIS event") + " poster";
    img.onload = () => img.classList.remove("shimmer");
    img.onerror = () => img.remove();
    card.appendChild(img);
  }

  const content = make("div", "detail-content");
  const top = make("div", "event-top");
  const status = (event.status || "Upcoming").trim().toLowerCase();
  const date = formatDate(event.date);
  if (date) top.appendChild(make("span", "event-date", date));
  const isConcluded = status === "concluded" || status === "completed";
  const badge = make(
    "span",
    "status" +
      (status === "ongoing"
        ? " ongoing"
        : isConcluded
          ? " concluded"
          : ""),
    status.replace(/^./, (s) => s.toUpperCase()),
  );
  top.appendChild(badge);
  content.appendChild(top);
  content.appendChild(
    make("h2", "event-title", event.title || "AIS Event"),
  );
  if (event.description) {
    content.appendChild(
      make("p", "event-description", event.description),
    );
  }
  const registration = safeUrl(event.registration_url);
  if (registration) {
    const actions = make("div", "event-actions");
    const link = make(
      "a",
      "event-button",
      isConcluded ? "View event" : "Register / Learn more",
    );
    link.href = registration;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    actions.appendChild(link);
    content.appendChild(actions);
  }
  card.appendChild(content);
  eventDetailView.appendChild(card);

  homeView.hidden = true;
  eventDetailView.hidden = false;
  window.scrollTo(0, 0);
}

function syncRoute() {
  const m = location.hash.match(/^#event-(\d+)$/);
  if (m) showEventDetail(Number(m[1]));
  else showHomeView();
}
window.addEventListener("hashchange", syncRoute);

const EVENTS_CACHE_KEY = "ais_events_cache_v1";

function renderEvents(visible) {
  loadedEvents = visible;
  upcomingContainer.replaceChildren();
  if (visible.length)
    visible.forEach((e, i) => upcomingContainer.appendChild(eventCard(e, i)));
  else
    upcomingContainer.appendChild(
      make(
        "div",
        "empty",
        "No events or announcements at the moment. Check back soon!",
      ),
    );
  syncRoute();
}

async function loadEvents(forceRefresh = false) {
  if (!EVENTS_CSV_URL || EVENTS_CSV_URL.includes("PASTE_PUBLISHED")) {
    upcomingContainer.replaceChildren(
      make(
        "div",
        "empty",
        "AIS events will appear here once the event manager is connected.",
      ),
    );
    return;
  }

  let cachedRaw = null;
  if (!forceRefresh) {
    try {
      cachedRaw = localStorage.getItem(EVENTS_CACHE_KEY);
      if (cachedRaw) renderEvents(JSON.parse(cachedRaw));
    } catch {
      cachedRaw = null;
      try {
        localStorage.removeItem(EVENTS_CACHE_KEY);
      } catch {}
    }
  }

  refreshButton.disabled = true;
  refreshButton.textContent = "Loading…";
  try {
    const separator = EVENTS_CSV_URL.includes("?") ? "&" : "?";
    const response = await fetch(
      `${EVENTS_CSV_URL}${separator}_t=${Date.now()}`,
      { cache: "no-store" },
    );
    if (!response.ok)
      throw new Error("Could not load the published event sheet.");
    const records = parseCSV(await response.text());
    const statusRank = (s) => {
      const v = (s || "upcoming").trim().toLowerCase();
      if (v === "ongoing") return 0;
      if (v === "concluded" || v === "completed") return 2;
      return 1;
    };
    const visible = records
      .filter((e) =>
        ["true", "yes", "1"].includes((e.visible || "true").toLowerCase()),
      )
      .map((event, sheetIndex) => ({ event, sheetIndex }))
      .sort(
        (a, b) =>
          statusRank(a.event.status) - statusRank(b.event.status) ||
          a.sheetIndex - b.sheetIndex,
      )
      .map(({ event }) => event);
    const freshRaw = JSON.stringify(visible);
    if (forceRefresh || freshRaw !== cachedRaw) {
      try {
        localStorage.setItem(EVENTS_CACHE_KEY, freshRaw);
      } catch {}
      renderEvents(visible);
    }
  } catch (error) {
    if (!cachedRaw) {
      upcomingContainer.replaceChildren(
        make(
          "div",
          "error",
          "We couldn't load the latest events right now. Please try refreshing in a moment.",
        ),
      );
    }
    console.error(error);
  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "↻ Refresh";
  }
}
const heroEl = document.querySelector(".hero");
window.addEventListener(
  "scroll",
  () => {
    if (heroEl) heroEl.classList.toggle("scrolled", window.scrollY > 4);
  },
  { passive: true },
);

refreshButton.addEventListener("click", () => loadEvents(true));
loadEvents();
setInterval(loadEvents, REFRESH_INTERVAL_MS);

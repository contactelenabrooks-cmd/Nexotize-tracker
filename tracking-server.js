// ============================================================
// OPEN + CLICK TRACKING SERVER — Node.js (Express)
// Deploy on: Railway / Render / VPS / Vercel (serverless)
// ============================================================

const express = require("express");
const fs      = require("fs");
const path    = require("path");

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── In-memory event store (replace with DB in production) ──
// Production: use PostgreSQL / Supabase / MongoDB
let events = []; // [{id, type, timestamp, ip, userAgent}]

// Load persisted events from file on startup
const EVENTS_FILE = "./events.json";
if (fs.existsSync(EVENTS_FILE)) {
  try { events = JSON.parse(fs.readFileSync(EVENTS_FILE, "utf8")); }
  catch (e) { events = []; }
}

function saveEvents() {
  fs.writeFileSync(EVENTS_FILE, JSON.stringify(events, null, 2));
}

// ─── 1x1 transparent GIF (tracking pixel) ───────────────────
const PIXEL = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

// ─── OPEN TRACKING ───────────────────────────────────────────
// Email contains: <img src="https://yourserver.com/track/open?id=LEAD_ID">
app.get("/track/open", (req, res) => {
  const { id } = req.query;

  if (id) {
    const event = {
      id,
      type:      "open",
      timestamp: new Date().toISOString(),
      ip:        req.headers["x-forwarded-for"] || req.ip,
      userAgent: req.headers["user-agent"] || "",
    };
    events.push(event);
    saveEvents();
    console.log(`[OPEN] Lead: ${id} at ${event.timestamp}`);
  }

  // Return invisible 1x1 pixel — MUST be fast
  res.set({
    "Content-Type":  "image/gif",
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    "Pragma":        "no-cache",
    "Expires":       "0",
  });
  res.send(PIXEL);
});

// ─── CLICK TRACKING ──────────────────────────────────────────
// Email links point to: /track/click?id=LEAD_ID&url=DESTINATION
app.get("/track/click", (req, res) => {
  const { id, url } = req.query;

  if (id && url) {
    const event = {
      id,
      type:        "click",
      timestamp:   new Date().toISOString(),
      destination: decodeURIComponent(url),
      ip:          req.headers["x-forwarded-for"] || req.ip,
      userAgent:   req.headers["user-agent"] || "",
    };
    events.push(event);
    saveEvents();
    console.log(`[CLICK] Lead: ${id} → ${event.destination}`);
  }

  // Redirect to actual destination
  const destination = url ? decodeURIComponent(url) : "https://yourwebsite.com";
  res.redirect(302, destination);
});

// ─── API: Get All Events (for Apps Script to sync) ───────────
// Apps Script calls: GET /api/events
// Add ?after=ISO_TIMESTAMP to get only new events
app.get("/api/events", (req, res) => {
  const { after, id } = req.query;

  let result = events;

  if (after) {
    const afterDate = new Date(after);
    result = result.filter(e => new Date(e.timestamp) > afterDate);
  }
  if (id) {
    result = result.filter(e => e.id === id);
  }

  res.json(result);
});

// ─── API: Summary Stats per Lead ─────────────────────────────
app.get("/api/summary", (req, res) => {
  const summary = {};

  events.forEach(event => {
    if (!summary[event.id]) {
      summary[event.id] = { opens: 0, clicks: 0, lastOpen: null, lastClick: null };
    }
    if (event.type === "open") {
      summary[event.id].opens++;
      summary[event.id].lastOpen = event.timestamp;
    }
    if (event.type === "click") {
      summary[event.id].clicks++;
      summary[event.id].lastClick = event.timestamp;
    }
  });

  res.json(summary);
});

// ─── API: Single Lead Stats ──────────────────────────────────
app.get("/api/lead/:id", (req, res) => {
  const { id } = req.params;
  const leadEvents = events.filter(e => e.id === id);
  const opens  = leadEvents.filter(e => e.type === "open").length;
  const clicks = leadEvents.filter(e => e.type === "click").length;
  res.json({ id, opens, clicks, events: leadEvents });
});

// ─── HEALTH CHECK ────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({ status: "ok", totalEvents: events.length, uptime: process.uptime() });
});

// ─── START SERVER ────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`Tracking server running on port ${PORT}`);
  console.log(`Open pixel:  GET /track/open?id=LEAD_ID`);
  console.log(`Click track: GET /track/click?id=LEAD_ID&url=DESTINATION`);
  console.log(`Events API:  GET /api/events`);
});

module.exports = app;

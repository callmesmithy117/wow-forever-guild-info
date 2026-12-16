"use strict";

const BANNER_URL = "https://docs.google.com/spreadsheets/d/1kgnBpmwMyGwtKuUgQ40Z5_B8kspbTEC1qihs2cZOPmU/gviz/tq?tqx=out:csv&sheet=Roster&range=A1:A1";
const BANNER_KEY = "wow-forever-banner";
const DEFAULT_BANNER = "WoW: Forever";

function parseCsv(text) {
  const src = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readCachedBanner() {
  try {
    return localStorage.getItem(BANNER_KEY) || "";
  } catch (err) {
    return "";
  }
}

function storeBanner(title) {
  try {
    if (title) localStorage.setItem(BANNER_KEY, title);
    else localStorage.removeItem(BANNER_KEY);
  } catch (err) {
    /* private mode */
  }
}

const PAGE_LABEL = {
  signup: "Sign Up",
  professions: "Professions",
};

function applyBanner(title) {
  const text = title && title.trim() ? title.trim() : DEFAULT_BANNER;
  const heading = document.getElementById("banner-title");
  if (heading) heading.textContent = text;
  const label = PAGE_LABEL[document.documentElement.dataset.bannerPage];
  document.title = label ? `${label} — ${text}` : text;
}

async function loadBanner() {
  try {
    const response = await fetch(`${BANNER_URL}&cb=${Date.now()}`, { cache: "no-store", credentials: "omit" });
    if (!response.ok) throw new Error("banner");
    const rows = parseCsv(await response.text());
    const value = String(rows[0] && rows[0][0] || "").trim();
    if (value) {
      storeBanner(value);
      applyBanner(value);
    } else {
      storeBanner("");
      applyBanner(DEFAULT_BANNER);
    }
  } catch (err) {
    applyBanner(readCachedBanner() || DEFAULT_BANNER);
  }
}

loadBanner();

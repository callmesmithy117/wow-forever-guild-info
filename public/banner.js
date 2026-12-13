"use strict";

const BANNER_KEY = "wow-forever-banner";
const DEFAULT_BANNER = "WoW: Forever";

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

function applyBanner(title) {
  const text = title && title.trim() ? title.trim() : DEFAULT_BANNER;
  const heading = document.getElementById("banner-title");
  if (heading) heading.textContent = text;
  const signup = document.documentElement.dataset.bannerPage === "signup";
  document.title = signup ? `Sign Up — ${text}` : text;
}

async function loadBanner() {
  try {
    const response = await fetch("/api/settings/banner", { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) throw new Error("banner");
    const body = await response.json();
    const value = String(body.banner_title || "").trim();
    storeBanner(value);
    applyBanner(value || DEFAULT_BANNER);
  } catch (err) {
    applyBanner(readCachedBanner() || DEFAULT_BANNER);
  }
}

loadBanner();

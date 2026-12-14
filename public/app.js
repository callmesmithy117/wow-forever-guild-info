"use strict";

const TZ_KEY = "wow-forever-tz";

const ZONE_IDS = {
  PT: "America/Los_Angeles",
  MT: "America/Denver",
  CT: "America/Chicago",
  ET: "America/New_York",
  AKT: "America/Anchorage",
  HT: "Pacific/Honolulu",
};

const ZONE_CAPTION = {
  MT: "Mountain (MT)",
  PT: "Pacific (PT)",
  CT: "Central (CT)",
  ET: "Eastern (ET)",
};

const CLASS_ORDER = ["Warrior", "Paladin", "Hunter", "Rogue", "Priest", "Shaman", "Mage", "Warlock", "Druid"];

const CLASS_COLORS = {
  Warrior: "#C69B6D",
  Paladin: "#F48CBA",
  Hunter: "#AAD372",
  Rogue: "#FFF468",
  Priest: "#FFFFFF",
  Shaman: "#0070DD",
  Mage: "#3FC7EB",
  Warlock: "#8788EE",
  Druid: "#FF7C0A",
};

const ROLES = ["Tank", "Healer", "Melee DPS", "Ranged DPS"];
const DAY_KEYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const HEAT_HOURS = [18, 19, 20, 21, 22];

const AUTH_ERRORS = {
  not_in_guild: "That Discord account isn’t in the guild.",
  state: "Discord login expired. Try again.",
  oauth_failed: "Discord login didn’t complete. Try again.",
  denied: "Discord login was cancelled.",
  not_configured: "Discord login isn’t configured on this server yet.",
};

const state = {
  raiders: [],
  updatedAt: null,
  tz: loadTz(),
  query: "",
  role: "All",
  classFilter: "All",
  sortKey: "role",
  sortDir: "asc",
  preview: null,
  me: null,
  showPrivate: false,
  mineIds: new Set(),
};

let loadToken = 0;

function loadTz() {
  try {
    const saved = localStorage.getItem(TZ_KEY);
    if (["MT", "PT", "CT", "ET", "Local"].includes(saved)) return saved;
  } catch (err) {
    /* private mode */
  }
  return "MT";
}

function saveTz(value) {
  try {
    localStorage.setItem(TZ_KEY, value);
  } catch (err) {
    /* private mode */
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}


function tzParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  let year = Number(parts.year);
  let month = Number(parts.month);
  let day = Number(parts.day);
  let hour = Number(parts.hour);
  if (hour === 24) {
    hour = 0;
    const rolled = addDays(year, month, day, 1);
    year = rolled.year;
    month = rolled.month;
    day = rolled.day;
  }
  return {
    year,
    month,
    day,
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function addDays(year, month, day, delta) {
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function zonedToUtc(year, month, day, hour, minute, timeZone) {
  let utc = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let i = 0; i < 4; i++) {
    const parts = tzParts(new Date(utc), timeZone);
    const actual = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const desired = Date.UTC(year, month - 1, day, hour, minute, 0);
    const diff = actual - desired;
    if (diff === 0) return utc;
    utc -= diff;
  }
  return utc;
}

function weekdayIndex(date, timeZone) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(date);
  return DAY_KEYS.indexOf(name);
}

function weekDates(timeZone, now) {
  const parts = tzParts(now, timeZone);
  const monday = addDays(parts.year, parts.month, parts.day, -weekdayIndex(now, timeZone));
  return DAY_KEYS.map((_, index) => addDays(monday.year, monday.month, monday.day, index));
}

function viewerTimeZone() {
  if (state.tz === "Local") {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  }
  return ZONE_IDS[state.tz];
}

function zoneShortName() {
  if (state.tz !== "Local") return state.tz;
  const zone = viewerTimeZone();
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value || "Local";
  } catch (err) {
    return "Local";
  }
}

function zoneCaption() {
  if (state.tz === "Local") {
    const short = zoneShortName();
    return short && short !== "Local" ? `Local (${short})` : "Local";
  }
  return ZONE_CAPTION[state.tz] || state.tz;
}

function instants(date, start, end, zoneId) {
  const startUtc = zonedToUtc(date.year, date.month, date.day, start.h, start.min, zoneId);
  const startMins = start.h * 60 + start.min;
  const endMins = end.h * 60 + end.min;
  const endDate = endMins <= startMins ? addDays(date.year, date.month, date.day, 1) : date;
  let endUtc = zonedToUtc(endDate.year, endDate.month, endDate.day, end.h, end.min, zoneId);
  if (endUtc <= startUtc) endUtc += 24 * 60 * 60 * 1000;
  return { startUtc, endUtc };
}

function minutesToClock(minute) {
  return { h: Math.floor(minute / 60), min: minute % 60 };
}

function dayWindow(raider, dayIndex, dates) {
  const window = raider.windows && raider.windows[dayIndex];
  if (!window) return null;
  return instants(dates[dayIndex], minutesToClock(window.startMin), minutesToClock(window.endMin), ZONE_IDS.MT);
}

function cellBounds(date, hour, timeZone) {
  let day = date;
  let clock = hour;
  if (hour >= 24) {
    day = addDays(date.year, date.month, date.day, 1);
    clock = hour - 24;
  }
  const startUtc = zonedToUtc(day.year, day.month, day.day, clock, 0, timeZone);
  return { startUtc, endUtc: startUtc + 60 * 60 * 1000 };
}

function overlaps(a, b) {
  return a.startUtc < b.endUtc && b.startUtc < a.endUtc;
}

function peopleAt(raiders, dayIndex, hour, dates, timeZone) {
  const cell = cellBounds(dates[dayIndex], hour, timeZone);
  const yes = [];
  const maybe = [];
  for (const raider of raiders) {
    const status = raider.days[dayIndex];
    if (status !== "Yes" && status !== "Maybe") continue;
    const window = dayWindow(raider, dayIndex, dates);
    if (!window || !overlaps(window, cell)) continue;
    if (status === "Yes") yes.push(raider);
    else maybe.push(raider);
  }
  yes.sort(compareRoleThenName);
  maybe.sort(compareRoleThenName);
  return { yes, maybe };
}

function allYesOverlap(raiders, dayIndex, dates, timeZone) {
  const yes = raiders.filter((raider) => raider.days[dayIndex] === "Yes");
  if (!yes.length) return { value: "—", note: "" };
  const windows = [];
  let missing = 0;
  for (const raider of yes) {
    const window = dayWindow(raider, dayIndex, dates);
    if (!window) {
      missing += 1;
      continue;
    }
    windows.push(window);
  }
  const missingNote = missing ? `${missing} without times` : "";
  if (!windows.length) return { value: "—", note: "No times listed" };
  const startUtc = Math.max(...windows.map((window) => window.startUtc));
  const endUtc = Math.min(...windows.map((window) => window.endUtc));
  if (startUtc >= endUtc) return { value: "None", note: missingNote || "No overlap" };
  return {
    value: `${formatClock(startUtc, timeZone)} – ${formatClock(endUtc, timeZone)}`,
    note: missingNote,
  };
}

function formatClock(utc, timeZone) {
  const parts = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(utc))) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const meridiem = String(parts.dayPeriod || "").replace(/\./g, "").toUpperCase();
  return `${parts.hour}:${parts.minute} ${meridiem}`;
}

function formatWindow(raider, kind, dates, timeZone) {
  const indexes = kind === "weekend" ? [5, 6] : [0, 1, 2, 3, 4];
  const active = indexes.filter((index) => raider.days[index] === "Yes" || raider.days[index] === "Maybe");
  if (!active.length) return "—";
  const labels = active.map((index) => {
    const window = dayWindow(raider, index, dates);
    if (!window) return "";
    return `${formatClock(window.startUtc, timeZone)} – ${formatClock(window.endUtc, timeZone)}`;
  });
  if (labels.some((label) => !label)) return "—";
  return new Set(labels).size === 1 ? labels[0] : "Varies";
}

function classColor(name) {
  return CLASS_COLORS[name] || "#d4af37";
}

function classText(name) {
  if (name === "Shaman") return "#63B3FF";
  return CLASS_COLORS[name] || "#ebe6da";
}

function roleRank(role) {
  const index = ROLES.indexOf(role);
  return index === -1 ? ROLES.length : index;
}

function roleClass(role) {
  if (role === "Tank") return "role-tank";
  if (role === "Healer") return "role-healer";
  if (role === "Melee DPS") return "role-melee";
  if (role === "Ranged DPS") return "role-ranged";
  return "role-other";
}

function compareRoleThenName(a, b) {
  const byRole = roleRank(a.role) - roleRank(b.role);
  if (byRole) return byRole;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

function yesCount(raider) {
  return raider.days.filter((day) => day === "Yes").length;
}

function formatAvg(levels) {
  if (!levels.length) return "—";
  const avg = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  const rounded = Math.round(avg * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatPercent(count, total) {
  if (!total) return "0%";
  return `${Math.round((count / total) * 100)}%`;
}

function formatList(items) {
  if (!items.length) return "—";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function bestNights(raiders) {
  const counts = DAY_KEYS.map((_, index) => raiders.filter((raider) => raider.days[index] === "Yes").length);
  const max = counts.length ? Math.max(...counts) : 0;
  if (max <= 0) return { max: 0, days: [] };
  return { max, days: DAY_KEYS.filter((_, index) => counts[index] === max) };
}

function hourHeading(hour) {
  if (hour === 24) return "12 AM";
  const shown = hour % 12 || 12;
  return `${shown} ${hour >= 12 ? "PM" : "AM"}`;
}

function formatHour(hour) {
  const normalized = hour >= 24 ? hour - 24 : hour;
  const shown = normalized % 12 || 12;
  const meridiem = normalized >= 12 ? "PM" : "AM";
  return `${shown}:00 ${meridiem}`;
}

function scheduleContext(now = new Date()) {
  const timeZone = viewerTimeZone();
  return { timeZone, dates: weekDates(timeZone, now), caption: zoneCaption() };
}

function matches(raider) {
  if (state.role !== "All" && raider.role !== state.role) return false;
  if (state.classFilter !== "All" && raider.className !== state.classFilter) return false;
  const query = state.query.trim().toLowerCase();
  if (!query) return true;
  return [raider.name, raider.spec, raider.offSpec, raider.className, raider.role]
    .join("\n")
    .toLowerCase()
    .includes(query);
}

function sortedRaiders(list, dates, timeZone) {
  const dir = state.sortDir === "desc" ? -1 : 1;
  const startOf = (raider, kind) => {
    const dayIndex = kind === "weekend" ? 5 : 0;
    const window = dayWindow(raider, dayIndex, dates);
    return window ? window.startUtc : null;
  };
  return list.slice().sort((a, b) => {
    let cmp = 0;
    if (state.sortKey === "name") cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    else if (state.sortKey === "role") cmp = roleRank(a.role) - roleRank(b.role);
    else if (state.sortKey === "spec") cmp = a.spec.localeCompare(b.spec, undefined, { sensitivity: "base" });
    else if (state.sortKey === "level") cmp = (a.level ?? -1) - (b.level ?? -1);
    else if (state.sortKey === "avail") cmp = yesCount(a) - yesCount(b);
    else if (state.sortKey === "discord") cmp = (a.discordName || "").localeCompare(b.discordName || "", undefined, { sensitivity: "base" });
    else if (state.sortKey === "notes") cmp = (a.notes || "").localeCompare(b.notes || "", undefined, { sensitivity: "base" });
    else if (state.sortKey === "weeknight" || state.sortKey === "weekend") {
      const aStart = startOf(a, state.sortKey);
      const bStart = startOf(b, state.sortKey);
      if (aStart == null && bStart == null) cmp = 0;
      else if (aStart == null) return 1;
      else if (bStart == null) return -1;
      else cmp = aStart - bStart;
    }
    if (cmp !== 0) return cmp * dir;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

function availPills(raider) {
  return `<div class="av-row">${raider.days.map((status, index) => {
    const cls = status === "Yes" ? "yes" : status === "Maybe" ? "maybe" : "no";
    return `<span class="av ${cls}" title="${esc(DAY_FULL[index])}: ${esc(status)}" aria-label="${esc(DAY_FULL[index])}: ${esc(status)}">${DAY_LETTERS[index]}</span>`;
  }).join("")}</div>`;
}

function specBlock(raider) {
  const off = raider.offSpec ? `<span class="spec-off">${esc(raider.offSpec)}</span>` : "";
  return `<div class="spec"><span class="spec-main">${esc(raider.spec || "—")}</span>${off}</div>`;
}

function renderStatus() {
  const dot = document.getElementById("live-dot");
  const text = document.getElementById("status-text");
  if (!state.updatedAt) {
    dot.classList.remove("is-live");
    text.textContent = "Loading roster…";
    return;
  }
  dot.classList.add("is-live");
  const stamp = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(state.updatedAt);
  text.textContent = `Live · Updated ${stamp}`;
}

function renderKpis() {
  const raiders = state.raiders;
  const total = raiders.length;
  const avg = formatAvg(raiders.filter((raider) => raider.level != null).map((raider) => raider.level));
  const roleCounts = Object.fromEntries(ROLES.map((role) => [role, raiders.filter((raider) => raider.role === role).length]));
  const best = bestNights(raiders);
  const bestValue = best.days.length === 7 ? "All week" : formatList(best.days);
  const bestSub = best.max
    ? (best.days.length > 1 ? `${best.max} Yes each` : `${best.max} Yes`)
    : "No Yes marks yet";
  const legend = ROLES.map((role) => {
    const count = roleCounts[role];
    const slug = role === "Melee DPS" ? "melee" : role === "Ranged DPS" ? "ranged" : role.toLowerCase();
    const swatch = slug === "tank" ? "var(--warrior)" : slug === "healer" ? "var(--yes)" : slug === "melee" ? "var(--druid)" : "var(--mage)";
    return `<li data-role-stat="${esc(role)}"><span class="swatch" style="background:${swatch}"></span><span>${esc(role)}</span><b>${count}</b><span class="pct">${formatPercent(count, total)}</span></li>`;
  }).join("");
  const segments = ROLES.map((role) => {
    const slug = role === "Melee DPS" ? "melee" : role === "Ranged DPS" ? "ranged" : role.toLowerCase();
    const size = total ? (roleCounts[role] / total) * 100 : 0;
    return `<span class="${slug}" style="width:${size}%"></span>`;
  }).join("");

  document.getElementById("kpis").innerHTML = `
    <article class="kpi">
      <p class="kpi-label">Total Raiders</p>
      <p class="kpi-value" data-kpi="total">${total}</p>
      <p class="kpi-sub">Signed up</p>
    </article>
    <article class="kpi">
      <p class="kpi-label">Average Level</p>
      <p class="kpi-value" data-kpi="avg">${esc(avg)}</p>
      <p class="kpi-sub">${total ? "Across the current roster" : "No levels yet"}</p>
    </article>
    <article class="kpi">
      <p class="kpi-label">Role Breakdown</p>
      <div class="stack" aria-hidden="true">${segments}</div>
      <ul class="role-legend">${legend}</ul>
    </article>
    <article class="kpi">
      <p class="kpi-label">Best Raid Night${best.days.length > 1 ? "s" : ""}</p>
      <p class="kpi-value" data-kpi="best">${esc(bestValue)}</p>
      <p class="kpi-sub" data-kpi="best-sub">${esc(bestSub)}</p>
    </article>`;
}

function splitLabel(tank, healer, melee, ranged) {
  const parts = [];
  if (tank) parts.push(`${tank} Tank${tank > 1 ? "s" : ""}`);
  if (healer) parts.push(`${healer} Healer${healer > 1 ? "s" : ""}`);
  const dps = melee + ranged;
  if (dps && melee && ranged) parts.push(`${dps} DPS (${melee} melee, ${ranged} ranged)`);
  else if (melee) parts.push(`${melee} Melee`);
  else if (ranged) parts.push(`${ranged} Ranged`);
  return parts.join(" · ");
}

function renderClasses() {
  const counts = new Map();
  for (const name of CLASS_ORDER) counts.set(name, { tank: 0, healer: 0, melee: 0, ranged: 0, other: 0 });
  const extras = [];
  for (const raider of state.raiders) {
    if (!counts.has(raider.className)) {
      counts.set(raider.className, { tank: 0, healer: 0, melee: 0, ranged: 0, other: 0 });
      extras.push(raider.className);
    }
    const bucket = counts.get(raider.className);
    if (raider.role === "Tank") bucket.tank += 1;
    else if (raider.role === "Healer") bucket.healer += 1;
    else if (raider.role === "Melee DPS") bucket.melee += 1;
    else if (raider.role === "Ranged DPS") bucket.ranged += 1;
    else bucket.other = (bucket.other || 0) + 1;
  }
  const names = CLASS_ORDER.concat(extras);
  const max = Math.max(1, ...names.map((name) => {
    const bucket = counts.get(name);
    return bucket.tank + bucket.healer + bucket.melee + bucket.ranged + (bucket.other || 0);
  }));
  document.getElementById("classes").innerHTML = names.map((name) => {
    const bucket = counts.get(name);
    const total = bucket.tank + bucket.healer + bucket.melee + bucket.ranged + (bucket.other || 0);
    const color = classColor(name);
    const split = total ? splitLabel(bucket.tank, bucket.healer, bucket.melee, bucket.ranged) : "";
    return `<div class="class-row" data-class="${esc(name)}" data-count="${total}">
      <div class="class-row-top">
        <span class="class-name-line"><span class="swatch" style="background:${color}"></span>${esc(name || "Unknown")}</span>
        <span class="class-count">${total}</span>
      </div>
      <div class="class-track" aria-hidden="true"><span class="class-fill" style="width:${(total / max) * 100}%;background:${color}"></span></div>
      ${split ? `<p class="class-split">${esc(split)}</p>` : ""}
    </div>`;
  }).join("");
}

function renderFilters() {
  const roles = ["All", ...ROLES];
  document.getElementById("role-filters").innerHTML = roles.map((role) => {
    const count = role === "All" ? state.raiders.length : state.raiders.filter((raider) => raider.role === role).length;
    const checked = state.role === role ? "true" : "false";
    return `<button type="button" role="radio" data-role="${esc(role)}" aria-checked="${checked}">${esc(role)} <span class="pill-count">${count}</span></button>`;
  }).join("");

  const classNames = ["All", ...CLASS_ORDER];
  for (const raider of state.raiders) {
    if (raider.className && !classNames.includes(raider.className)) classNames.push(raider.className);
  }
  document.getElementById("class-filters").innerHTML = classNames.map((name) => {
    const count = name === "All" ? state.raiders.length : state.raiders.filter((raider) => raider.className === name).length;
    const checked = state.classFilter === name ? "true" : "false";
    const dot = name === "All" ? "" : `<span class="swatch" style="background:${classColor(name)}"></span>`;
    return `<button type="button" role="radio" data-class-filter="${esc(name)}" aria-checked="${checked}">${dot}${esc(name)} <span class="pill-count">${count}</span></button>`;
  }).join("");
}

function heatFill(count, max) {
  if (!count || !max) return { fill: "rgba(255,255,255,0.035)", ink: "#7e8798" };
  const t = count / max;
  const alpha = 0.2 + t * 0.8;
  return {
    fill: `rgba(212, 175, 55, ${alpha.toFixed(3)})`,
    ink: t > 0.72 ? "#1a1408" : "#f6edd2",
  };
}

function renderAvailability() {
  const { timeZone, dates, caption } = scheduleContext();
  document.getElementById("tz-note").textContent = `Times shown in ${caption}. Daily counts are Yes / Maybe / No. The overlap is everyone who marked Yes.`;
  document.getElementById("roster-tz").textContent = `Times in ${caption}`;
  for (const button of document.querySelectorAll("#tz-switch [data-tz]")) {
    button.setAttribute("aria-checked", button.dataset.tz === state.tz ? "true" : "false");
  }

  const best = bestNights(state.raiders);
  const bestSet = new Set(best.days);
  document.getElementById("day-summary").innerHTML = `<ol class="day-list">${DAY_KEYS.map((day, index) => {
    let yes = 0;
    let maybe = 0;
    let no = 0;
    for (const raider of state.raiders) {
      if (raider.days[index] === "Yes") yes += 1;
      else if (raider.days[index] === "Maybe") maybe += 1;
      else no += 1;
    }
    const overlap = allYesOverlap(state.raiders, index, dates, timeZone);
    return `<li class="${bestSet.has(day) ? "is-best" : ""}" data-day-summary="${day}" data-yes="${yes}" data-overlap="${esc(overlap.value)}" data-overlap-note="${esc(overlap.note)}">
      <span class="day-name">${day}</span>
      <span class="day-counts"><span class="yes">${yes} Yes</span><span class="maybe">${maybe} Maybe</span><span class="no">${no} No</span></span>
      <span class="day-overlap"><span class="overlap-label">Yes overlap</span><span class="overlap-value">${esc(overlap.value)}</span><span class="overlap-note">${esc(overlap.note)}</span></span>
    </li>`;
  }).join("")}</ol>`;

  let max = 0;
  const cells = DAY_KEYS.map((day, index) => HEAT_HOURS.map((hour) => {
    const people = peopleAt(state.raiders, index, hour, dates, timeZone);
    max = Math.max(max, people.yes.length);
    return { day, index, hour, people };
  }));

  const header = `<div class="heat-corner"></div>${HEAT_HOURS.map((hour) => `<div class="heat-hour">${hourHeading(hour)}</div>`).join("")}`;
  const body = cells.map((row) => row.map((cellInfo, cellIndex) => {
    if (cellIndex === 0) {
      return `<div class="heat-day">${cellInfo.day}</div>${heatButton(cellInfo, max, caption)}`;
    }
    return heatButton(cellInfo, max, caption);
  }).join("")).join("");
  document.getElementById("heatmap").innerHTML = `<div class="heat" role="grid" aria-label="Hourly Yes overlap, Monday through Sunday, 6 PM to 11 PM">${header}${body}</div>`;
  document.getElementById("heat-legend").innerHTML = `<span>0</span><span class="heat-legend-bar"></span><span>${max}</span>`;
  if (state.preview) fillDrawer(state.preview.day, state.preview.hour);
}

function heatButton(cellInfo, max, caption) {
  const tone = heatFill(cellInfo.people.yes.length, max);
  const count = cellInfo.people.yes.length;
  const label = `${DAY_FULL[cellInfo.index]} ${formatHour(cellInfo.hour)} ${caption}, ${count} available. Click to view.`;
  const shown = count ? String(count) : "";
  const active = state.preview && state.preview.day === cellInfo.day && state.preview.hour === String(cellInfo.hour) ? " is-active" : "";
  return `<button type="button" class="heat-cell${active}" role="gridcell" data-heat="${cellInfo.day}-${cellInfo.hour}" data-day="${cellInfo.day}" data-hour="${cellInfo.hour}" data-count="${count}" style="--fill:${tone.fill};--ink-cell:${tone.ink}" aria-label="${esc(label)}">${shown}</button>`;
}

const DRAWER_ROLES = [
  ["Tank", "Tanks"],
  ["Healer", "Healers"],
  ["Melee DPS", "Melee DPS"],
  ["Ranged DPS", "Ranged DPS"],
];

function slotWindowLabel(raider, dayIndex, dates, timeZone) {
  const window = dayWindow(raider, dayIndex, dates);
  if (!window) return "—";
  return `${formatClock(window.startUtc, timeZone)} – ${formatClock(window.endUtc, timeZone)}`;
}

function fillDrawer(day, hour) {
  const index = DAY_KEYS.indexOf(day);
  const hourNum = Number(hour);
  if (index < 0 || !HEAT_HOURS.includes(hourNum)) return;
  const slotChanged = !state.preview || state.preview.day !== day || state.preview.hour !== String(hourNum);
  const { timeZone, dates } = scheduleContext();
  const people = peopleAt(state.raiders, index, hourNum, dates, timeZone);
  state.preview = { day, hour: String(hourNum) };
  for (const button of document.querySelectorAll(".heat-cell")) {
    button.classList.toggle("is-active", button.dataset.day === day && button.dataset.hour === String(hourNum));
  }
  const short = zoneShortName();
  document.getElementById("drawer-title").textContent = `${DAY_FULL[index]} · ${formatHour(hourNum)} ${short}`;
  const count = people.yes.length;
  document.getElementById("drawer-count").textContent = `${count} available`;
  document.getElementById("drawer-pills").innerHTML = DRAWER_ROLES.map(([role, label]) => {
    const n = people.yes.filter((raider) => raider.role === role).length;
    return `<span class="drawer-pill ${roleClass(role)}">${esc(label)} <b>${n}</b></span>`;
  }).join("");

  const known = new Set(ROLES);
  const sections = DRAWER_ROLES.map(([role, label]) => ({
    role,
    label,
    raiders: people.yes.filter((raider) => raider.role === role),
  })).filter((section) => section.raiders.length);
  const other = people.yes.filter((raider) => !known.has(raider.role));
  if (other.length) sections.push({ role: "Other", label: "Other", raiders: other });

  const body = document.getElementById("drawer-body");
  body.innerHTML = sections.length
    ? sections.map((section) => `
        <section class="drawer-group" data-role-group="${esc(section.role)}">
          <h4>${esc(section.label)}</h4>
          <ul class="drawer-list">
            ${section.raiders.map((raider) => {
              const spec = raider.spec || "—";
              const off = raider.offSpec ? ` · ${esc(raider.offSpec)}` : "";
              return `<li class="drawer-raider" data-drawer-raider="${esc(raider.name)}" style="--class:${classColor(raider.className)}">
                <div class="drawer-raider-main">
                  <span class="char-name" style="color:${classText(raider.className)}"><span class="swatch" style="background:${classColor(raider.className)}"></span>${esc(raider.name)}</span>
                  <span class="drawer-level">${raider.level ?? "—"}</span>
                </div>
                <p class="drawer-meta">${esc(spec)}${off}</p>
                <p class="drawer-window">${esc(slotWindowLabel(raider, index, dates, timeZone))}</p>
              </li>`;
            }).join("")}
          </ul>
        </section>`).join("")
    : `<p class="drawer-empty">No one marked Yes for this hour.</p>`;
  if (slotChanged) body.scrollTop = 0;
}

function setDrawerOpen(open) {
  const drawer = document.getElementById("heat-drawer");
  const backdrop = document.getElementById("drawer-backdrop");
  drawer.classList.toggle("is-open", open);
  backdrop.classList.toggle("is-open", open);
  drawer.setAttribute("aria-hidden", open ? "false" : "true");
  const mobile = window.matchMedia("(max-width: 767px)").matches;
  drawer.setAttribute("aria-modal", open && mobile ? "true" : "false");
  drawer.toggleAttribute("inert", !open);
  document.body.classList.toggle("drawer-open", open);
  if (!open) {
    state.preview = null;
    document.querySelectorAll(".heat-cell.is-active").forEach((cell) => cell.classList.remove("is-active"));
  }
}

let drawerReturnFocus = null;

function openDrawer(day, hour, trigger) {
  const drawer = document.getElementById("heat-drawer");
  const wasOpen = drawer.classList.contains("is-open");
  if (trigger) drawerReturnFocus = trigger;
  fillDrawer(day, hour);
  setDrawerOpen(true);
  if (!wasOpen) drawerReturnFocus = trigger || document.activeElement;
}

function closeDrawer() {
  if (!document.getElementById("heat-drawer").classList.contains("is-open")) return;
  const back = drawerReturnFocus;
  setDrawerOpen(false);
  if (back && document.contains(back)) back.focus();
}

function renderRoster() {
  const { timeZone, dates } = scheduleContext();
  const visible = sortedRaiders(state.raiders.filter(matches), dates, timeZone);
  const showing = document.getElementById("showing");
  const filtered = visible.length !== state.raiders.length || state.query.trim() || state.role !== "All" || state.classFilter !== "All";
  showing.textContent = state.raiders.length
    ? (filtered ? `Showing ${visible.length} of ${state.raiders.length}` : `${state.raiders.length} raider${state.raiders.length === 1 ? "" : "s"}`)
    : "";

  document.getElementById("roster-none").hidden = state.raiders.length !== 0;
  document.getElementById("roster-empty").hidden = !(state.raiders.length && visible.length === 0);
  document.getElementById("table-wrap").hidden = visible.length === 0;
  document.getElementById("roster-cards").hidden = visible.length === 0;

  const discordCol = document.getElementById("col-discord");
  const notesCol = document.getElementById("col-notes");
  if (discordCol) discordCol.hidden = !state.showPrivate;
  if (notesCol) notesCol.hidden = !state.showPrivate;
  const headers = document.querySelectorAll(".roster-table th:not([hidden])");
  const keys = ["name", "role", "spec", "level", "avail", "weeknight", "weekend"].concat(state.showPrivate ? ["discord", "notes"] : []);
  headers.forEach((th, index) => {
    const active = keys[index] === state.sortKey;
    th.setAttribute("aria-sort", active ? (state.sortDir === "asc" ? "ascending" : "descending") : "none");
    const button = th.querySelector("button");
    const label = button.dataset.label || button.textContent.replace(/[↑↓]\s*$/, "").trim();
    button.dataset.label = label;
    button.textContent = active ? `${label} ${state.sortDir === "asc" ? "↑" : "↓"}` : label;
  });

  document.getElementById("roster-body").innerHTML = visible.map((raider) => {
    const weeknight = formatWindow(raider, "weeknight", dates, timeZone);
    const weekend = formatWindow(raider, "weekend", dates, timeZone);
    const edit = canEdit(raider) ? `<a class="edit-link" href="signup.html?id=${encodeURIComponent(raider.id)}">Edit</a>` : "";
    const extra = state.showPrivate
      ? `<td>${esc(raider.discordName || "—")}</td><td class="notes-cell">${esc(raider.notes || "—")}</td>`
      : "";
    return `<tr data-character="${esc(raider.name)}" data-weeknight="${esc(weeknight)}" data-weekend="${esc(weekend)}">
      <td><span class="char-name" style="color:${classText(raider.className)}"><span class="swatch" style="background:${classColor(raider.className)}"></span>${esc(raider.name)}</span><span class="class-label">${esc(raider.className || "—")}</span>${edit}</td>
      <td><span class="role-badge ${roleClass(raider.role)}">${esc(raider.role || "—")}</span></td>
      <td>${specBlock(raider)}</td>
      <td class="level">${raider.level ?? "—"}</td>
      <td>${availPills(raider)}</td>
      <td class="window">${esc(weeknight)}</td>
      <td class="window">${esc(weekend)}</td>
      ${extra}
    </tr>`;
  }).join("");

  document.getElementById("roster-cards").innerHTML = visible.map((raider) => {
    const weeknight = formatWindow(raider, "weeknight", dates, timeZone);
    const weekend = formatWindow(raider, "weekend", dates, timeZone);
    const off = raider.offSpec ? `<span class="spec-off">Off-spec ${esc(raider.offSpec)}</span>` : "";
    const edit = canEdit(raider) ? `<a class="edit-link" href="signup.html?id=${encodeURIComponent(raider.id)}">Edit</a>` : "";
    const privateBits = state.showPrivate
      ? `<p class="card-sub">${esc(raider.discordName || "No Discord")}${raider.notes ? ` · ${esc(raider.notes)}` : ""}</p>`
      : "";
    return `<article class="raider-card" data-character="${esc(raider.name)}" data-weeknight="${esc(weeknight)}" data-weekend="${esc(weekend)}" style="--class:${classColor(raider.className)}">
      <div class="card-top">
        <div>
          <div class="char-name" style="color:${classText(raider.className)}"><span class="swatch" style="background:${classColor(raider.className)}"></span>${esc(raider.name)}</div>
          <p class="card-sub">${esc(raider.className || "Unknown")}</p>
          ${edit}
          ${privateBits}
        </div>
        <div class="card-level">${raider.level ?? "—"}</div>
      </div>
      <span class="role-badge ${roleClass(raider.role)}">${esc(raider.role || "—")}</span>
      <div class="card-spec"><span class="spec-main">${esc(raider.spec || "—")}</span>${off}</div>
      ${availPills(raider)}
      <div class="card-windows">
        <div><span>Weeknights</span><span>${esc(weeknight)}</span></div>
        <div><span>Weekends</span><span>${esc(weekend)}</span></div>
      </div>
    </article>`;
  }).join("");
}

function render() {
  renderStatus();
  renderKpis();
  renderClasses();
  renderFilters();
  renderAvailability();
  renderRoster();
}

function showLoaded() {
  document.getElementById("skeleton").hidden = true;
  document.getElementById("error").hidden = true;
  document.getElementById("content").hidden = false;
  document.getElementById("banner").hidden = true;
}

function showInitialError(message) {
  document.getElementById("skeleton").hidden = true;
  document.getElementById("content").hidden = true;
  document.getElementById("banner").hidden = true;
  document.getElementById("error").hidden = false;
  document.getElementById("error-text").textContent = message;
  document.getElementById("live-dot").classList.remove("is-live");
  document.getElementById("status-text").textContent = "Offline · Roster unavailable";
}

function showRefreshError(message) {
  document.getElementById("banner").hidden = false;
  document.getElementById("banner-text").textContent = message;
}

function setBusy(busy) {
  document.getElementById("refresh").classList.toggle("is-busy", busy);
  document.getElementById("refresh").disabled = busy;
  const retry = document.getElementById("retry");
  retry.disabled = busy;
}

function fromApi(raider) {
  const byDay = new Map((raider.availability || []).map((row) => [row.day_of_week, row]));
  const days = [];
  const windows = [];
  for (let index = 0; index < 7; index += 1) {
    const row = byDay.get(index);
    days.push(row && row.status ? row.status : "No");
    windows.push(row && row.start_min != null && row.end_min != null
      ? { startMin: row.start_min, endMin: row.end_min }
      : null);
  }
  const spec = raider.preferred_spec === "Other / Custom" && raider.spec_notes
    ? raider.spec_notes
    : (raider.preferred_spec || "");
  return {
    id: raider.id,
    name: raider.character_name,
    className: raider.class_name,
    role: raider.primary_role,
    spec,
    offSpec: raider.off_spec || "",
    level: raider.level,
    zoneId: ZONE_IDS.MT,
    zoneLabel: raider.time_zone || "MT",
    days,
    windows,
    discordName: raider.owner_global_name || raider.owner_username || "",
    notes: raider.notes || "",
  };
}

function canEdit(raider) {
  if (!state.me || !raider.id) return false;
  return Boolean(state.me.is_officer) || state.mineIds.has(raider.id);
}

function applyBannerTitle(title) {
  const text = title && String(title).trim();
  if (!text) return;
  const heading = document.getElementById("banner-title");
  if (heading) heading.textContent = text;
  document.title = text;
  const input = document.getElementById("banner-input");
  if (input && document.activeElement !== input) input.value = text;
  try { localStorage.setItem("wow-forever-banner", text); } catch (err) { /* private mode */ }
}

function renderAuth() {
  const login = document.getElementById("login-link");
  const who = document.getElementById("who");
  const logout = document.getElementById("logout");
  const bannerEdit = document.getElementById("banner-edit");
  const signedIn = Boolean(state.me);
  if (login) login.hidden = signedIn;
  if (logout) logout.hidden = !signedIn;
  if (who) {
    who.hidden = !signedIn;
    if (state.me) {
      const name = state.me.global_name || state.me.username;
      who.innerHTML = `${esc(name)}${state.me.is_officer ? ' <span class="officer-chip">Officer</span>' : ""}`;
    }
  }
  if (bannerEdit) bannerEdit.hidden = !(state.me && state.me.is_officer);
}

function showAuthError() {
  const params = new URLSearchParams(location.search);
  const code = params.get("auth_error");
  const box = document.getElementById("auth-error");
  const text = document.getElementById("auth-error-text");
  if (!box || !text || !code || !AUTH_ERRORS[code]) return;
  text.textContent = AUTH_ERRORS[code];
  box.hidden = false;
}

async function loadRoster() {
  const token = ++loadToken;
  setBusy(true);
  if (!state.raiders.length) {
    document.getElementById("skeleton").hidden = false;
    document.getElementById("error").hidden = true;
    document.getElementById("status-text").textContent = "Loading roster…";
  }
  try {
    const meResponse = await fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" });
    const meBody = meResponse.ok ? await meResponse.json() : null;
    state.me = meBody && meBody.authenticated ? meBody : null;
    state.mineIds = new Set();
    if (state.me) {
      const mineResponse = await fetch("/api/raiders/mine", { cache: "no-store", credentials: "same-origin" });
      if (mineResponse.ok) {
        const mine = await mineResponse.json();
        state.mineIds = new Set((mine.raiders || []).map((raider) => raider.id));
      }
    }
    let response = null;
    state.showPrivate = false;
    if (state.me && state.me.is_officer) {
      response = await fetch("/api/admin/roster", { cache: "no-store", credentials: "same-origin" });
      if (response.ok) state.showPrivate = true;
    }
    if (!response || !response.ok) {
      state.showPrivate = false;
      response = await fetch(`/api/roster?cb=${Date.now()}`, { cache: "no-store", credentials: "same-origin" });
    }
    if (!response.ok) throw new Error(`The roster replied with HTTP ${response.status}.`);
    const body = await response.json();
    if (token !== loadToken) return;
    state.raiders = (body.raiders || []).map(fromApi);
    state.updatedAt = new Date();
    if (body.banner_title) applyBannerTitle(body.banner_title);
    showLoaded();
    renderAuth();
    render();
  } catch (err) {
    if (token !== loadToken) return;
    const message = err && err.message
      ? err.message
      : "The roster couldn’t be reached. Check the connection, then try again.";
    if (!state.raiders.length) showInitialError(message);
    else showRefreshError(`Couldn’t refresh the roster. Showing the last roster that loaded. ${message}`);
  } finally {
    if (token === loadToken) setBusy(false);
  }
}

function onSort(key) {
  if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
  else {
    state.sortKey = key;
    state.sortDir = key === "level" || key === "avail" ? "desc" : "asc";
  }
  renderRoster();
}

function bind() {
  document.getElementById("refresh").addEventListener("click", loadRoster);
  document.getElementById("retry").addEventListener("click", loadRoster);
  document.getElementById("banner-retry").addEventListener("click", loadRoster);
  document.getElementById("search").addEventListener("input", (event) => {
    state.query = event.target.value;
    renderRoster();
  });
  document.getElementById("role-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-role]");
    if (!button) return;
    state.role = button.dataset.role;
    renderFilters();
    renderRoster();
  });
  document.getElementById("class-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-class-filter]");
    if (!button) return;
    state.classFilter = button.dataset.classFilter;
    renderFilters();
    renderRoster();
  });
  document.querySelector(".roster-table thead").addEventListener("click", (event) => {
    const button = event.target.closest("[data-sort]");
    if (!button) return;
    onSort(button.dataset.sort);
  });
  document.getElementById("tz-switch").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tz]");
    if (!button) return;
    state.tz = button.dataset.tz;
    saveTz(state.tz);
    renderAvailability();
    renderRoster();
  });
  const heatmap = document.getElementById("heatmap");
  const tip = document.getElementById("heat-tip");
  const placeTip = (button) => {
    const count = Number(button.dataset.count || 0);
    tip.textContent = `${count} available · Click to view`;
    tip.hidden = false;
    const rect = button.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    let top = rect.top - tipRect.height - 8;
    if (top < 8) top = rect.bottom + 8;
    left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  };
  heatmap.addEventListener("mouseover", (event) => {
    const button = event.target.closest(".heat-cell");
    if (!button) return;
    placeTip(button);
  });
  heatmap.addEventListener("mouseout", (event) => {
    const next = event.relatedTarget && event.relatedTarget.closest
      ? event.relatedTarget.closest(".heat-cell")
      : null;
    if (next && heatmap.contains(next)) return;
    tip.hidden = true;
  });
  heatmap.addEventListener("click", (event) => {
    const button = event.target.closest(".heat-cell");
    if (!button) return;
    tip.hidden = true;
    openDrawer(button.dataset.day, button.dataset.hour, button);
  });
  const logout = document.getElementById("logout");
  if (logout) logout.addEventListener("click", async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    location.href = "/";
  });
  const bannerEdit = document.getElementById("banner-edit");
  if (bannerEdit) bannerEdit.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = document.getElementById("banner-input");
    const response = await fetch("/api/settings/banner", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ banner_title: input.value }),
    });
    if (!response.ok) return;
    const body = await response.json();
    applyBannerTitle(body.banner_title);
  });
  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDrawer();
  });
}

bind();
showAuthError();
loadRoster();

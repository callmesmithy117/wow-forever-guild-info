"use strict";

const FORM_ACTION = "https://docs.google.com/forms/d/e/1FAIpQLSfNqbk4mUdjCLyX0a5UrXlLPa1Cn1OPzFYIkL9ZDpBrFi_9Lg/formResponse";

const ENTRY = {
  character: "921493665",
  discord: "1004803582",
  className: "1239726128",
  role: "1378884875",
  spec: "709027973",
  offSpec: "2004476813",
  level: "1755439375",
  zone: "957668754",
  Monday: "1291976174",
  Tuesday: "2045753487",
  Wednesday: "280870239",
  Thursday: "594344198",
  Friday: "430410645",
  Saturday: "1533726500",
  Sunday: "260623406",
  weeknightStart: "1047707127",
  weeknightEnd: "1840114007",
  weekendStart: "1753065351",
  weekendEnd: "1410685270",
  notes: "915154285",
  daily: "1730218164",
};

const CLASSES = ["Warrior", "Paladin", "Hunter", "Rogue", "Priest", "Shaman", "Mage", "Warlock", "Druid"];
const ROLES = ["Tank", "Healer", "Melee DPS", "Ranged DPS"];
const AVAILABILITY = ["Yes", "Maybe", "No"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAYS = DAYS.slice(0, 5);
const WEEKEND_DAYS = ["Saturday", "Sunday"];

const CLASS_COLOR = {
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

const SUGGESTED_ROLES = {
  Warrior: ["Tank", "Melee DPS"],
  Paladin: ["Tank", "Healer", "Melee DPS"],
  Hunter: ["Ranged DPS"],
  Rogue: ["Melee DPS"],
  Priest: ["Healer", "Ranged DPS"],
  Shaman: ["Healer", "Melee DPS", "Ranged DPS"],
  Mage: ["Ranged DPS"],
  Warlock: ["Ranged DPS"],
  Druid: ["Tank", "Healer", "Melee DPS", "Ranged DPS"],
};

const OTHER_SPEC = "Other / Custom";
const NO_OFF_SPEC = "None";
const CLASS_SPECS = {
  Warrior: ["Protection", "Fury", "Fury/Prot", "Arms"],
  Paladin: ["Holy", "Protection", "Retribution"],
  Hunter: ["Marksmanship", "Beast Mastery", "Survival"],
  Rogue: ["Combat", "Assassination", "Subtlety"],
  Priest: ["Holy", "Discipline", "Shadow"],
  Shaman: ["Restoration", "Elemental", "Enhancement"],
  Mage: ["Frost", "Fire", "Arcane"],
  Warlock: ["Destro / SM-Ruin", "Affliction", "Demonology"],
  Druid: ["Feral Tank", "Feral DPS (Cat)", "Restoration", "Balance"],
};

const WEEKNIGHT_STARTS = ["4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM"];
const WEEKNIGHT_ENDS = ["7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM", "11:30 PM", "12:00 AM", "12:30 AM", "1:00 AM", "1:30 AM", "2:00 AM"];
const WEEKEND_STARTS = ["Same as weeknights", "10:00 AM", "11:00 AM", "12:00 PM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM"];
const WEEKEND_ENDS = ["Same as weeknights", "6:00 PM", "7:00 PM", "8:00 PM", "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM", "11:30 PM", "12:00 AM", "12:30 AM", "1:00 AM", "1:30 AM", "2:00 AM", "3:00 AM"];

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MT_ORIGIN = 18 * 60;
const SLOT_STEP = 30;
const START_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const END_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const DEFAULT_WINDOW = { start: 0, end: 10 };

function formatMinutes(total) {
  const normalized = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const minute = normalized % 60;
  let hour = Math.floor(normalized / 60);
  const meridiem = hour >= 12 ? "PM" : "AM";
  hour %= 12;
  if (hour === 0) hour = 12;
  return `${hour}:${String(minute).padStart(2, "0")} ${meridiem}`;
}

function clockMinutes(label) {
  const match = String(label || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3].toUpperCase();
  if (meridiem === "PM" && hour !== 12) hour += 12;
  if (meridiem === "AM" && hour === 12) hour = 0;
  return hour * 60 + minute;
}

const ZONE_IDS = {
  "Pacific (PT)": "America/Los_Angeles",
  "Mountain (MT)": "America/Denver",
  "Central (CT)": "America/Chicago",
  "Eastern (ET)": "America/New_York",
  "Alaska (AKT)": "America/Anchorage",
  "Hawaii (HT)": "Pacific/Honolulu",
};

const COMMON_ZONES = [
  ["PT", "Pacific (PT)"],
  ["MT", "Mountain (MT)"],
  ["CT", "Central (CT)"],
  ["ET", "Eastern (ET)"],
];
const OTHER_ZONES = [
  ["AKT", "Alaska (AKT)"],
  ["HT", "Hawaii (HT)"],
];

const ZONE_MATCH = [
  [["America/Los_Angeles", "America/Vancouver", "America/Tijuana"], "Pacific (PT)"],
  [["America/Denver", "America/Boise", "America/Phoenix", "America/Edmonton"], "Mountain (MT)"],
  [["America/Chicago", "America/Winnipeg", "America/Mexico_City", "America/Regina"], "Central (CT)"],
  [["America/New_York", "America/Toronto", "America/Detroit", "America/Indiana/Indianapolis"], "Eastern (ET)"],
  [["America/Anchorage", "America/Juneau", "America/Sitka", "America/Nome", "America/Yakutat"], "Alaska (AKT)"],
  [["Pacific/Honolulu"], "Hawaii (HT)"],
];

const state = {
  className: "",
  role: "",
  zone: "",
  zoneOtherOpen: false,
  windows: Object.fromEntries(DAYS.map((day) => [day, { ...DEFAULT_WINDOW }])),
  days: Object.fromEntries(DAYS.map((day) => [day, ""])),
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function detectZone() {
  let tz = "";
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch (err) {
    tz = "";
  }
  if (tz.startsWith("America/Indiana")) return "Eastern (ET)";
  for (const [zones, label] of ZONE_MATCH) {
    if (zones.includes(tz)) return label;
  }
  return "";
}

function renderChoices() {
  document.getElementById("class-choices").innerHTML = CLASSES.map((name) => {
    const color = CLASS_COLOR[name];
    return `<button type="button" class="choice" role="radio" aria-checked="${state.className === name}" data-group="class" data-value="${esc(name)}"><span class="swatch" style="background:${color}"></span>${esc(name)}</button>`;
  }).join("");

  const allowed = state.className ? (SUGGESTED_ROLES[state.className] || []) : null;
  if (allowed && state.role && !allowed.includes(state.role)) state.role = "";
  if (allowed && allowed.length === 1) state.role = allowed[0];
  document.getElementById("role-hint").textContent = state.className
    ? "Roles this class can't play are disabled."
    : "Pick a class. Roles that class can't play are disabled.";
  document.getElementById("role-choices").innerHTML = ROLES.map((role) => {
    const enabled = !allowed || allowed.includes(role);
    return `<button type="button" class="choice" role="radio" aria-checked="${state.role === role}" aria-disabled="${enabled ? "false" : "true"}" ${enabled ? "" : "disabled"} data-group="role" data-value="${esc(role)}">${esc(role)}</button>`;
  }).join("");

  renderZones();
  renderSpecSelects();
}

function renderZones() {
  const extraSelected = OTHER_ZONES.some(([, full]) => full === state.zone);
  const otherOpen = state.zoneOtherOpen || extraSelected;
  const zoneButton = ([short, full]) => (
    `<button type="button" class="choice" role="radio" aria-checked="${state.zone === full}" data-group="zone" data-value="${esc(full)}">${esc(short)}</button>`
  );
  document.getElementById("tz-choices").innerHTML = `${COMMON_ZONES.map(zoneButton).join("")}<button type="button" class="choice" id="tz-other-toggle" aria-expanded="${otherOpen}" aria-checked="${extraSelected}">Other</button>`;
  const other = document.getElementById("tz-other");
  other.hidden = !otherOpen;
  other.innerHTML = OTHER_ZONES.map(zoneButton).join("");
}

function optionList(options) {
  return options.map((option) => `<option value="${esc(option)}">${esc(option)}</option>`).join("");
}

function renderSpecSelects() {
  const preferred = document.getElementById("preferred-spec");
  const off = document.getElementById("off-spec");
  const previousPreferred = preferred.value;
  const previousOff = off.value;
  const specs = CLASS_SPECS[state.className] || [];
  if (!state.className) {
    preferred.disabled = true;
    off.disabled = true;
    preferred.innerHTML = `<option value="">Select a class first</option>`;
    off.innerHTML = `<option value="">Select a class first</option>`;
    syncSpecNotesFlag();
    return;
  }
  preferred.disabled = false;
  off.disabled = false;
  preferred.innerHTML = `<option value="">Choose a spec</option>${optionList(specs)}<option value="${esc(OTHER_SPEC)}">${esc(OTHER_SPEC)}</option>`;
  off.innerHTML = `<option value="${esc(NO_OFF_SPEC)}">${esc(NO_OFF_SPEC)}</option>${optionList(specs)}<option value="${esc(OTHER_SPEC)}">${esc(OTHER_SPEC)}</option>`;
  const preferredAllowed = new Set([...specs, OTHER_SPEC]);
  preferred.value = preferredAllowed.has(previousPreferred) ? previousPreferred : "";
  const offAllowed = new Set([NO_OFF_SPEC, ...specs, OTHER_SPEC]);
  off.value = offAllowed.has(previousOff) ? previousOff : NO_OFF_SPEC;
  syncSpecNotesFlag();
}

function syncSpecNotesFlag() {
  const custom = document.getElementById("preferred-spec").value === OTHER_SPEC;
  const flag = document.getElementById("spec-notes-flag");
  flag.textContent = custom ? "Required" : "Optional";
  flag.className = custom ? "req" : "opt";
}

function dayIsActive(day) {
  return state.days[day] === "Yes" || state.days[day] === "Maybe";
}

function weekendActive() {
  return WEEKEND_DAYS.some(dayIsActive);
}

function tzOffsetMs(timeZone, date) {
  const parts = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const hour = Number(parts.hour) === 24 ? 0 : Number(parts.hour);
  const asUTC = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), hour, Number(parts.minute), Number(parts.second));
  return asUTC - date.getTime();
}

function zoneShiftMinutes(instant = new Date()) {
  const zoneId = ZONE_IDS[state.zone] || "America/Denver";
  if (zoneId === "America/Denver") return 0;
  return Math.round((tzOffsetMs(zoneId, instant) - tzOffsetMs("America/Denver", instant)) / 60000);
}

function shiftedMinutes(index) {
  return MT_ORIGIN + index * SLOT_STEP + zoneShiftMinutes();
}

function slotLabel(index) {
  return formatMinutes(shiftedMinutes(index));
}

function sortableMinutes(index) {
  let minute = ((shiftedMinutes(index) % (24 * 60)) + 24 * 60) % (24 * 60);
  if (minute < 12 * 60) minute += 24 * 60;
  return minute;
}

function nearestClosed(list, minutes) {
  const clocks = list.filter((item) => item !== "Same as weeknights");
  let best = clocks[0];
  let bestDistance = Infinity;
  for (const item of clocks) {
    let minute = clockMinutes(item);
    const candidates = minute < 12 * 60 ? [minute, minute + 24 * 60] : [minute];
    for (const candidate of candidates) {
      const distance = Math.abs(candidate - minutes);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = item;
      }
    }
  }
  return best;
}

function aggregateWindow(days, startList, endList, fallback) {
  const active = days.filter(dayIsActive);
  if (!active.length) return fallback;
  let earliest = Infinity;
  let latest = -Infinity;
  for (const day of active) {
    earliest = Math.min(earliest, sortableMinutes(state.windows[day].start));
    latest = Math.max(latest, sortableMinutes(state.windows[day].end));
  }
  if (!Number.isFinite(earliest)) return fallback;
  return { start: nearestClosed(startList, earliest), end: nearestClosed(endList, latest) };
}

function timeSelect(day, kind, slots, selected, active) {
  const label = kind === "start" ? "Start" : "End";
  const options = slots.map((index) => (
    `<option value="${index}"${index === selected ? " selected" : ""}>${esc(slotLabel(index))}</option>`
  )).join("");
  return `<label class="day-slot"><span>${label}</span><select data-time-day="${day}" data-time-kind="${kind}" aria-label="${esc(day)} ${label}"${active ? "" : " disabled"}>${options}</select></label>`;
}

function renderDays() {
  const grid = document.getElementById("day-grid");
  if (!grid) return;
  grid.innerHTML = DAYS.map((day) => {
    const active = dayIsActive(day);
    const window = state.windows[day];
    const times = `<div class="day-times${active ? "" : " is-inactive"}"${active ? "" : ' aria-hidden="true"'}>${timeSelect(day, "start", START_SLOTS, window.start, active)}${timeSelect(day, "end", END_SLOTS, window.end, active)}</div>`;
    return `<div class="day-row">
      <span class="day-row-name">${day.slice(0, 3)}</span>
      <div class="seg" role="radiogroup" aria-label="${esc(day)}">
        ${AVAILABILITY.map((value) => `<button type="button" role="radio" aria-checked="${state.days[day] === value}" data-day="${day}" data-value="${value}">${value}</button>`).join("")}
      </div>
      ${times}
    </div>`;
  }).join("");
}

function setDayStatus(day, value) {
  state.days[day] = value;
  renderDays();
}

function setDayTime(day, kind, index) {
  const window = { ...state.windows[day], [kind]: index };
  if (window.end <= window.start) {
    if (kind === "start") window.end = window.start + 1;
    else window.start = window.end - 1;
  }
  state.windows[day] = window;
  renderDays();
}

function readValues() {
  return {
    character: document.getElementById("character-name").value.trim(),
    discord: document.getElementById("discord-name").value.trim(),
    spec: document.getElementById("preferred-spec").value,
    offSpec: document.getElementById("off-spec").value,
    specNotes: document.getElementById("spec-notes").value.trim(),
    level: document.getElementById("level").value.trim(),
    notes: document.getElementById("notes").value.trim(),
  };
}

function validate() {
  const values = readValues();
  const errors = [];
  if (!values.character) errors.push(["character-name", "Character Name is required."]);
  if (!values.discord) errors.push(["discord-name", "Discord Name is required."]);
  if (!state.className) errors.push(["class-choices", "Class is required."]);
  if (!state.role) errors.push(["role-choices", "Primary Role is required."]);
  if (!values.spec) errors.push(["preferred-spec", "Preferred Spec is required."]);
  if (values.spec === OTHER_SPEC && !values.specNotes) {
    errors.push(["spec-notes", "Spec Notes are required when Preferred Spec is Other / Custom."]);
  }
  if (!/^\d+$/.test(values.level) || Number(values.level) < 1 || Number(values.level) > 60) {
    errors.push(["level", "Current Level must be a whole number from 1 to 60."]);
  }
  if (!state.zone) errors.push(["tz-choices", "Time Zone is required."]);
  if (DAYS.some((day) => !state.days[day])) errors.push(["day-grid", "Choose Yes, Maybe, or No for every day."]);
  for (const day of DAYS) {
    if (!dayIsActive(day)) continue;
    const window = state.windows[day];
    if (!window || window.end <= window.start) {
      errors.push(["day-grid", `${day} needs an end time later than its start.`]);
      break;
    }
  }
  return errors;
}

function showErrors(errors) {
  const box = document.getElementById("form-errors");
  document.querySelectorAll(".is-invalid").forEach((node) => node.classList.remove("is-invalid"));
  if (!errors.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = `<strong>Check these before submitting.</strong><ul>${errors.map(([id, message]) => `<li><a href="#${esc(id)}">${esc(message)}</a></li>`).join("")}</ul>`;
  for (const [id] of errors) {
    const node = document.getElementById(id);
    if (!node) continue;
    node.classList.add("is-invalid");
    if (node.closest(".field")) node.closest(".field").classList.add("is-invalid");
  }
  box.scrollIntoView({ block: "nearest" });
}

function buildPayload() {
  const values = readValues();
  const params = new URLSearchParams();
  const add = (id, value) => params.set(`entry.${id}`, value);
  add(ENTRY.character, values.character);
  add(ENTRY.discord, values.discord);
  add(ENTRY.className, state.className);
  add(ENTRY.role, state.role);
  add(ENTRY.spec, values.spec === OTHER_SPEC ? values.specNotes : values.spec);
  add(ENTRY.offSpec, values.offSpec === NO_OFF_SPEC ? "" : values.offSpec);
  add(ENTRY.level, String(Number(values.level)));
  add(ENTRY.zone, state.zone);
  for (const day of DAYS) add(ENTRY[day], state.days[day]);
  const weeknight = aggregateWindow(WEEKDAYS, WEEKNIGHT_STARTS, WEEKNIGHT_ENDS, { start: "6:00 PM", end: "11:00 PM" });
  add(ENTRY.weeknightStart, weeknight.start);
  add(ENTRY.weeknightEnd, weeknight.end);
  if (weekendActive()) {
    const weekend = aggregateWindow(WEEKEND_DAYS, WEEKEND_STARTS, WEEKEND_ENDS, weeknight);
    add(ENTRY.weekendStart, weekend.start);
    add(ENTRY.weekendEnd, weekend.end);
  }
  const schedule = DAYS.map((day, index) => {
    if (!dayIsActive(day)) return "";
    const window = state.windows[day];
    return `${DAY_SHORT[index]} ${slotLabel(window.start)}-${slotLabel(window.end)}`;
  }).filter(Boolean).join("; ");
  if (schedule) add(ENTRY.daily, schedule);
  let notes = values.notes;
  if (values.spec !== OTHER_SPEC && values.specNotes) {
    const specNote = `Spec note: ${values.specNotes}`;
    notes = notes ? `${specNote}\n${notes}` : specNote;
  }
  if (notes) add(ENTRY.notes, notes);
  params.set("fvv", "1");
  params.set("pageHistory", "0");
  params.set("submissionTimestamp", "-1");
  return params;
}

function showConfirmation() {
  document.getElementById("signup-form").hidden = true;
  document.getElementById("confirmation").hidden = false;
  document.getElementById("confirmation").scrollIntoView({ block: "nearest" });
}

async function submitForm(event) {
  event.preventDefault();
  const errors = validate();
  showErrors(errors);
  if (errors.length) return;
  const button = document.getElementById("submit-btn");
  button.disabled = true;
  button.textContent = "Submitting…";
  try {
    await fetch(FORM_ACTION, {
      method: "POST",
      mode: "no-cors",
      body: buildPayload(),
    });
    showConfirmation();
  } catch (err) {
    showErrors([["submit-btn", "Couldn't reach the signup form. Check your connection and try again."]]);
  } finally {
    button.disabled = false;
    button.textContent = "Submit roster info";
  }
}

function on(id, type, handler) {
  const node = document.getElementById(id);
  if (node) node.addEventListener(type, handler);
}

function bind() {
  const form = document.getElementById("signup-form");
  if (form) form.addEventListener("click", (event) => {
    const clicked = event.target.closest("button");
    if (clicked && clicked.type !== "submit") event.preventDefault();
    const choice = event.target.closest("[data-group]");
    if (choice) {
      const value = choice.dataset.value;
      if (choice.dataset.group === "class") state.className = value;
      if (choice.dataset.group === "role") {
        if (choice.disabled || choice.getAttribute("aria-disabled") === "true") return;
        state.role = value;
      }
      if (choice.dataset.group === "zone") {
        state.zone = value;
        if (OTHER_ZONES.some(([, full]) => full === value)) state.zoneOtherOpen = true;
        renderDays();
      }
      renderChoices();
      return;
    }
    if (event.target.closest("#tz-other-toggle")) {
      state.zoneOtherOpen = !state.zoneOtherOpen;
      renderZones();
      return;
    }
    const dayButton = event.target.closest("[data-day]");
    if (dayButton) setDayStatus(dayButton.dataset.day, dayButton.dataset.value);
  });
  if (form) form.addEventListener("change", (event) => {
    const select = event.target.closest("select[data-time-day]");
    if (!select) return;
    setDayTime(select.dataset.timeDay, select.dataset.timeKind, Number(select.value));
  });

  on("preferred-spec", "change", syncSpecNotesFlag);

  on("signup-form", "submit", submitForm);
  on("edit-again", "click", () => {
    document.getElementById("confirmation").hidden = true;
    document.getElementById("signup-form").hidden = false;
    document.getElementById("character-name").focus();
  });
}

bind();
state.zone = detectZone();
if (OTHER_ZONES.some(([, full]) => full === state.zone)) state.zoneOtherOpen = true;
renderChoices();
renderDays();

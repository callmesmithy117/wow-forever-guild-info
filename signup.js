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

const SPEC_SUGGESTIONS = {
  Warrior: ["Fury", "Arms", "Prot"],
  Paladin: ["Holy", "Prot", "Ret"],
  Hunter: ["Beastmaster", "Marksmanship", "Survival"],
  Rogue: ["Combat", "Assassination", "Subtlety"],
  Priest: ["Discipline", "Holy", "Shadow"],
  Shaman: ["Resto", "Elemental", "Enhancement"],
  Mage: ["Frost", "Fire", "Arcane"],
  Warlock: ["Affliction", "Demonology", "Destruction"],
  Druid: ["Feral Tank", "Feral Cat", "Resto", "Balance"],
};

const ZONES = ["Pacific (PT)", "Mountain (MT)", "Central (CT)", "Eastern (ET)", "Alaska (AKT)", "Hawaii (HT)"];

const WEEKNIGHT_STARTS = ["4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM"];
const WEEKNIGHT_ENDS = ["7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM", "11:30 PM", "12:00 AM", "12:30 AM", "1:00 AM", "1:30 AM", "2:00 AM"];
const WEEKEND_STARTS = ["Same as weeknights", "10:00 AM", "11:00 AM", "12:00 PM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM"];
const WEEKEND_ENDS = ["Same as weeknights", "6:00 PM", "7:00 PM", "8:00 PM", "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM", "11:30 PM", "12:00 AM", "12:30 AM", "1:00 AM", "1:30 AM", "2:00 AM", "3:00 AM"];

const WEEKNIGHT_PRESETS = [
  ["5:00 PM", "10:00 PM"],
  ["6:00 PM", "11:00 PM"],
  ["6:30 PM", "11:00 PM"],
  ["7:00 PM", "12:00 AM"],
  ["8:00 PM", "11:30 PM"],
];

const WEEKEND_PRESETS = [
  ["Same as weeknights", "Same as weeknights"],
  ["10:00 AM", "11:00 PM"],
  ["12:00 PM", "11:00 PM"],
  ["6:00 PM", "2:00 AM"],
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

function clockMinutes(label) {
  const match = String(label).match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (match[3] === "PM" && hour !== 12) hour += 12;
  if (match[3] === "AM" && hour === 12) hour = 0;
  return hour * 60 + minute;
}

function windowIsValid(start, end) {
  if (start === "Same as weeknights" || end === "Same as weeknights") {
    return start === "Same as weeknights" && end === "Same as weeknights";
  }
  const startMin = clockMinutes(start);
  const endMin = clockMinutes(end);
  if (startMin == null || endMin == null) return false;
  const endAdjusted = endMin <= startMin ? endMin + 24 * 60 : endMin;
  const duration = endAdjusted - startMin;
  return duration > 0 && duration <= 18 * 60;
}

function fillSelect(select, options, placeholder) {
  const current = select.value;
  select.innerHTML = `<option value="">${esc(placeholder)}</option>${options.map((option) => `<option value="${esc(option)}">${esc(option)}</option>`).join("")}`;
  if (options.includes(current)) select.value = current;
}

function renderChoices() {
  document.getElementById("class-choices").innerHTML = CLASSES.map((name) => {
    const color = CLASS_COLOR[name];
    return `<button type="button" class="choice" role="radio" aria-checked="${state.className === name}" data-group="class" data-value="${esc(name)}"><span class="swatch" style="background:${color}"></span>${esc(name)}</button>`;
  }).join("");

  const suggested = new Set(SUGGESTED_ROLES[state.className] || ROLES);
  document.getElementById("role-choices").innerHTML = ROLES.map((role) => {
    const mark = suggested.has(role) ? " is-suggested" : "";
    return `<button type="button" class="choice${mark}" role="radio" aria-checked="${state.role === role}" data-group="role" data-value="${esc(role)}">${esc(role)}</button>`;
  }).join("");

  document.getElementById("tz-choices").innerHTML = ZONES.map((zone) => (
    `<button type="button" class="choice" role="radio" aria-checked="${state.zone === zone}" data-group="zone" data-value="${esc(zone)}">${esc(zone)}</button>`
  )).join("");

  const specs = SPEC_SUGGESTIONS[state.className] || [];
  const specValue = document.getElementById("preferred-spec").value.trim();
  const offValue = document.getElementById("off-spec").value.trim();
  document.getElementById("spec-choices").innerHTML = specs.map((spec) => (
    `<button type="button" class="choice" aria-pressed="${specValue === spec}" data-fill="preferred-spec" data-value="${esc(spec)}">${esc(spec)}</button>`
  )).join("");
  document.getElementById("offspec-choices").innerHTML = ["None", ...specs].map((spec) => (
    `<button type="button" class="choice" aria-pressed="${offValue === spec}" data-fill="off-spec" data-value="${esc(spec)}">${esc(spec)}</button>`
  )).join("");
}

function renderDays() {
  document.getElementById("day-grid").innerHTML = DAYS.map((day) => `
    <div class="day-row">
      <span class="day-row-name">${day.slice(0, 3)}</span>
      <div class="seg" role="radiogroup" aria-label="${day}">
        ${AVAILABILITY.map((value) => `<button type="button" role="radio" aria-checked="${state.days[day] === value}" data-day="${day}" data-value="${value}">${value}</button>`).join("")}
      </div>
    </div>`).join("");
}

function weekendActive() {
  return WEEKEND_DAYS.some((day) => state.days[day] === "Yes" || state.days[day] === "Maybe");
}

function syncWeekendVisibility() {
  document.getElementById("weekend-fields").hidden = !weekendActive();
}

function renderPresets() {
  document.getElementById("wn-presets").innerHTML = WEEKNIGHT_PRESETS.map(([start, end]) => (
    `<button type="button" class="choice" data-preset="weeknight" data-start="${esc(start)}" data-end="${esc(end)}">${esc(start)} – ${esc(end)}</button>`
  )).join("");
  document.getElementById("we-presets").innerHTML = WEEKEND_PRESETS.map(([start, end]) => {
    const label = start === "Same as weeknights" ? "Same as weeknights" : `${start} – ${end}`;
    return `<button type="button" class="choice" data-preset="weekend" data-start="${esc(start)}" data-end="${esc(end)}">${esc(label)}</button>`;
  }).join("");
}

function markPreset(kind) {
  const start = document.getElementById(kind === "weeknight" ? "wn-start" : "we-start").value;
  const end = document.getElementById(kind === "weeknight" ? "wn-end" : "we-end").value;
  document.querySelectorAll(`[data-preset="${kind}"]`).forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.start === start && button.dataset.end === end ? "true" : "false");
  });
}

function setDays(days, value) {
  for (const day of days) state.days[day] = value;
  renderDays();
  syncWeekendVisibility();
}

function readValues() {
  return {
    character: document.getElementById("character-name").value.trim(),
    discord: document.getElementById("discord-name").value.trim(),
    spec: document.getElementById("preferred-spec").value.trim(),
    offSpec: document.getElementById("off-spec").value.trim(),
    level: document.getElementById("level").value.trim(),
    notes: document.getElementById("notes").value.trim(),
    weeknightStart: document.getElementById("wn-start").value,
    weeknightEnd: document.getElementById("wn-end").value,
    weekendStart: document.getElementById("we-start").value,
    weekendEnd: document.getElementById("we-end").value,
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
  if (!/^\d+$/.test(values.level) || Number(values.level) < 1 || Number(values.level) > 60) {
    errors.push(["level", "Current Level must be a whole number from 1 to 60."]);
  }
  if (!state.zone) errors.push(["tz-choices", "Time Zone is required."]);
  if (DAYS.some((day) => !state.days[day])) errors.push(["day-grid", "Choose Yes, Maybe, or No for every day."]);
  if (!values.weeknightStart || !values.weeknightEnd) {
    errors.push(["wn-start", "Weeknight start and end are required."]);
  } else if (!windowIsValid(values.weeknightStart, values.weeknightEnd)) {
    errors.push(["wn-end", "Weeknight end has to be later than the start. After midnight, pick an AM end such as 12:00 AM."]);
  }
  if (weekendActive()) {
    if (!values.weekendStart || !values.weekendEnd) {
      errors.push(["we-start", "Weekend start and end are required when Saturday or Sunday is Yes or Maybe."]);
    } else if (!windowIsValid(values.weekendStart, values.weekendEnd)) {
      errors.push(["we-end", "Weekend end has to be later than the start, or choose Same as weeknights for both."]);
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
  add(ENTRY.spec, values.spec);
  if (values.offSpec) add(ENTRY.offSpec, values.offSpec);
  add(ENTRY.level, String(Number(values.level)));
  add(ENTRY.zone, state.zone);
  for (const day of DAYS) add(ENTRY[day], state.days[day]);
  add(ENTRY.weeknightStart, values.weeknightStart);
  add(ENTRY.weeknightEnd, values.weeknightEnd);
  if (weekendActive()) {
    add(ENTRY.weekendStart, values.weekendStart);
    add(ENTRY.weekendEnd, values.weekendEnd);
  }
  if (values.notes) add(ENTRY.notes, values.notes);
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

function bind() {
  document.getElementById("signup-form").addEventListener("click", (event) => {
    const choice = event.target.closest("[data-group]");
    if (choice) {
      const value = choice.dataset.value;
      if (choice.dataset.group === "class") state.className = value;
      if (choice.dataset.group === "role") state.role = value;
      if (choice.dataset.group === "zone") state.zone = value;
      renderChoices();
      return;
    }
    const fill = event.target.closest("[data-fill]");
    if (fill) {
      const input = document.getElementById(fill.dataset.fill);
      input.value = fill.dataset.value;
      renderChoices();
      return;
    }
    const dayButton = event.target.closest("[data-day]");
    if (dayButton) {
      state.days[dayButton.dataset.day] = dayButton.dataset.value;
      renderDays();
      syncWeekendVisibility();
      return;
    }
    const preset = event.target.closest("[data-preset]");
    if (preset) {
      const startId = preset.dataset.preset === "weeknight" ? "wn-start" : "we-start";
      const endId = preset.dataset.preset === "weeknight" ? "wn-end" : "we-end";
      document.getElementById(startId).value = preset.dataset.start;
      document.getElementById(endId).value = preset.dataset.end;
      markPreset(preset.dataset.preset);
    }
  });

  document.getElementById("preferred-spec").addEventListener("input", renderChoices);
  document.getElementById("off-spec").addEventListener("input", renderChoices);
  document.getElementById("wn-start").addEventListener("change", () => markPreset("weeknight"));
  document.getElementById("wn-end").addEventListener("change", () => markPreset("weeknight"));
  document.getElementById("we-start").addEventListener("change", () => markPreset("weekend"));
  document.getElementById("we-end").addEventListener("change", () => markPreset("weekend"));

  document.getElementById("apply-weeknights").addEventListener("click", () => {
    setDays(WEEKDAYS, "Yes");
    if (!document.getElementById("wn-start").value) document.getElementById("wn-start").value = "6:00 PM";
    if (!document.getElementById("wn-end").value) document.getElementById("wn-end").value = "11:00 PM";
    markPreset("weeknight");
  });

  document.getElementById("copy-weekend").addEventListener("click", () => {
    if (!weekendActive()) setDays(WEEKEND_DAYS, "Yes");
    document.getElementById("we-start").value = "Same as weeknights";
    document.getElementById("we-end").value = "Same as weeknights";
    syncWeekendVisibility();
    markPreset("weekend");
  });

  document.getElementById("signup-form").addEventListener("submit", submitForm);
  document.getElementById("edit-again").addEventListener("click", () => {
    document.getElementById("confirmation").hidden = true;
    document.getElementById("signup-form").hidden = false;
    document.getElementById("character-name").focus();
  });
}

fillSelect(document.getElementById("wn-start"), WEEKNIGHT_STARTS, "Choose");
fillSelect(document.getElementById("wn-end"), WEEKNIGHT_ENDS, "Choose");
fillSelect(document.getElementById("we-start"), WEEKEND_STARTS, "Leave blank");
fillSelect(document.getElementById("we-end"), WEEKEND_ENDS, "Leave blank");
state.zone = detectZone();
renderChoices();
renderDays();
renderPresets();
syncWeekendVisibility();
bind();

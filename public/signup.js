"use strict";

const ZONE_DETECT = [
  [["America/Los_Angeles", "America/Vancouver", "America/Tijuana"], "PT"],
  [["America/Denver", "America/Boise", "America/Phoenix", "America/Edmonton"], "MT"],
  [["America/Chicago", "America/Winnipeg", "America/Mexico_City", "America/Regina"], "CT"],
  [["America/New_York", "America/Toronto", "America/Detroit", "America/Indiana/Indianapolis"], "ET"],
  [["America/Anchorage", "America/Juneau", "America/Sitka", "America/Nome"], "AKT"],
  [["Pacific/Honolulu"], "HT"],
];

const AUTH_ERRORS = {
  not_in_guild: "That Discord account isn’t in the guild.",
  state: "Discord login expired. Try again.",
  oauth_failed: "Discord login didn’t complete. Try again.",
  denied: "Discord login was cancelled.",
  not_configured: "Discord login isn’t configured on this server yet.",
};

const state = {
  me: null,
  meta: null,
  mine: [],
  editingId: null,
  className: "",
  role: "",
  zone: "",
  slots: [],
  availability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({
    day_of_week: day,
    status: "",
    start_min: null,
    end_min: null,
  })),
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function detectZone(codes) {
  let tz = "";
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (err) { tz = ""; }
  if (tz.startsWith("America/Indiana")) return "ET";
  for (const [zones, code] of ZONE_DETECT) {
    if (zones.includes(tz) && codes.includes(code)) return code;
  }
  return codes.includes("MT") ? "MT" : (codes[0] || "MT");
}

function currentClass() {
  return (state.meta?.classes || []).find((entry) => entry.name === state.className) || null;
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
  box.innerHTML = `<strong>Check these before saving.</strong><ul>${errors.map(([id, message]) => `<li><a href="#${esc(id)}">${esc(message)}</a></li>`).join("")}</ul>`;
  box.scrollIntoView({ block: "nearest" });
}

function renderChoices() {
  const classes = state.meta?.classes || [];
  document.getElementById("class-choices").innerHTML = classes.map((entry) => (
    `<button type="button" class="choice" role="radio" aria-checked="${state.className === entry.name}" data-group="class" data-value="${esc(entry.name)}"><span class="swatch" style="background:${esc(entry.color)}"></span>${esc(entry.name)}</button>`
  )).join("");

  const allowed = currentClass()?.roles || null;
  if (allowed && state.role && !allowed.includes(state.role)) state.role = "";
  if (allowed && allowed.length === 1) state.role = allowed[0];
  document.getElementById("role-hint").textContent = state.className
    ? "Roles this class can't play are disabled."
    : "Pick a class. Roles that class can't play are disabled.";
  const roles = ["Tank", "Healer", "Melee DPS", "Ranged DPS"];
  document.getElementById("role-choices").innerHTML = roles.map((role) => {
    const enabled = !allowed || allowed.includes(role);
    return `<button type="button" class="choice" role="radio" aria-checked="${state.role === role}" ${enabled ? "" : "disabled"} data-group="role" data-value="${esc(role)}">${esc(role)}</button>`;
  }).join("");

  const zones = state.meta?.time_zones || [];
  document.getElementById("tz-choices").innerHTML = zones.map((zone) => (
    `<button type="button" class="choice" role="radio" aria-checked="${state.zone === zone.code}" data-group="zone" data-value="${esc(zone.code)}">${esc(zone.code)}</button>`
  )).join("");
  renderSpecs();
  renderDays();
}

function renderSpecs() {
  const info = currentClass();
  const preferred = document.getElementById("preferred-spec");
  const off = document.getElementById("off-spec");
  const other = state.meta?.other_spec || "Other / Custom";
  const previousPreferred = preferred.value;
  const previousOff = off.value;
  if (!info) {
    preferred.disabled = true;
    off.disabled = true;
    preferred.innerHTML = `<option value="">Select a class first</option>`;
    off.innerHTML = `<option value="">Select a class first</option>`;
    syncSpecNotesFlag();
    return;
  }
  preferred.disabled = false;
  off.disabled = false;
  const options = info.specs.map((spec) => `<option value="${esc(spec)}">${esc(spec)}</option>`).join("");
  preferred.innerHTML = `<option value="">Choose a spec</option>${options}<option value="${esc(other)}">${esc(other)}</option>`;
  off.innerHTML = `<option value="">None</option>${options}<option value="${esc(other)}">${esc(other)}</option>`;
  const preferredAllowed = new Set([...info.specs, other]);
  preferred.value = preferredAllowed.has(previousPreferred) ? previousPreferred : "";
  off.value = new Set(["", ...info.specs, other]).has(previousOff) ? previousOff : "";
  syncSpecNotesFlag();
}

function syncSpecNotesFlag() {
  const other = state.meta?.other_spec || "Other / Custom";
  const custom = document.getElementById("preferred-spec").value === other || document.getElementById("off-spec").value === other;
  const flag = document.getElementById("spec-notes-flag");
  flag.textContent = custom ? "Required" : "Optional";
  flag.className = custom ? "req" : "opt";
}

function renderDays() {
  const days = state.meta?.days || [];
  document.getElementById("day-editor").innerHTML = days.map((day) => {
    const row = state.availability[day.day_of_week];
    const showTimes = row.status === "Yes" || row.status === "Maybe";
    const starts = state.slots.slice(0, -1);
    const ends = state.slots.filter((slot) => row.start_min == null || slot.start_min > row.start_min);
    return `<div class="day-editor-row">
      <div class="day-editor-top">
        <span class="day-row-name">${esc(day.name)}</span>
        <div class="seg" role="radiogroup" aria-label="${esc(day.name)}">
          ${["Yes", "Maybe", "No"].map((value) => `<button type="button" role="radio" aria-checked="${row.status === value}" data-day="${day.day_of_week}" data-status="${value}">${value}</button>`).join("")}
        </div>
      </div>
      <div class="day-times" ${showTimes ? "" : "hidden"}>
        <label class="field" for="start-${day.day_of_week}">Start
          <select id="start-${day.day_of_week}" data-time="start" data-day="${day.day_of_week}">
            ${starts.map((slot) => `<option value="${slot.start_min}" ${Number(row.start_min) === slot.start_min ? "selected" : ""}>${esc(slot.label)}</option>`).join("")}
          </select>
        </label>
        <label class="field" for="end-${day.day_of_week}">End
          <select id="end-${day.day_of_week}" data-time="end" data-day="${day.day_of_week}">
            ${ends.map((slot) => `<option value="${slot.start_min}" ${Number(row.end_min) === slot.start_min ? "selected" : ""}>${esc(slot.label)}</option>`).join("")}
          </select>
        </label>
      </div>
    </div>`;
  }).join("");
}

function renderMine() {
  const select = document.getElementById("mine-select");
  const current = state.editingId == null ? "" : String(state.editingId);
  const options = [`<option value="">New character</option>`].concat(state.mine.map((raider) => (
    `<option value="${raider.id}">${esc(raider.character_name)}</option>`
  )));
  if (state.editingId && !state.mine.some((raider) => raider.id === state.editingId)) {
    options.push(`<option value="${state.editingId}">Character #${state.editingId}</option>`);
  }
  select.innerHTML = options.join("");
  select.value = current;
  document.getElementById("delete-btn").hidden = !state.editingId;
}

async function loadSlots() {
  const response = await fetch(`/api/schedule/slots?time_zone=${encodeURIComponent(state.zone)}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Couldn’t load raid times.");
  const body = await response.json();
  state.slots = body.slots || [];
  for (const row of state.availability) {
    if (row.status !== "Yes" && row.status !== "Maybe") continue;
    if (!state.slots.some((slot) => slot.start_min === row.start_min)) row.start_min = state.slots[0]?.start_min ?? null;
    const ends = state.slots.filter((slot) => slot.start_min > row.start_min);
    if (!ends.some((slot) => slot.start_min === row.end_min)) row.end_min = ends.at(-1)?.start_min ?? null;
  }
}

function blankAvailability() {
  state.availability = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
    day_of_week: day,
    status: "",
    start_min: null,
    end_min: null,
  }));
}

function applyRaider(raider) {
  state.editingId = raider.id;
  state.className = raider.class_name;
  state.role = raider.primary_role;
  state.zone = raider.time_zone;
  document.getElementById("character-name").value = raider.character_name || "";
  document.getElementById("level").value = raider.level ?? "";
  document.getElementById("notes").value = raider.notes || "";
  document.getElementById("spec-notes").value = raider.spec_notes || "";
  blankAvailability();
  for (const row of raider.availability || []) {
    const target = state.availability[row.day_of_week];
    if (!target) continue;
    target.status = row.status;
    target.start_min = row.start_min;
    target.end_min = row.end_min;
  }
  renderChoices();
  document.getElementById("preferred-spec").value = raider.preferred_spec || "";
  document.getElementById("off-spec").value = raider.off_spec || "";
  syncSpecNotesFlag();
  renderMine();
}

function clearForm() {
  state.editingId = null;
  state.className = "";
  state.role = "";
  document.getElementById("character-name").value = "";
  document.getElementById("level").value = "";
  document.getElementById("notes").value = "";
  document.getElementById("spec-notes").value = "";
  document.getElementById("save-note").hidden = true;
  blankAvailability();
  renderChoices();
  renderMine();
}

function payload() {
  return {
    character_name: document.getElementById("character-name").value.trim(),
    class_name: state.className,
    primary_role: state.role,
    preferred_spec: document.getElementById("preferred-spec").value,
    off_spec: document.getElementById("off-spec").value,
    spec_notes: document.getElementById("spec-notes").value.trim(),
    level: Number(document.getElementById("level").value),
    time_zone: state.zone,
    notes: document.getElementById("notes").value.trim(),
    availability: state.availability.map((row) => ({
      day_of_week: row.day_of_week,
      status: row.status,
      start_min: row.status === "No" ? null : row.start_min,
      end_min: row.status === "No" ? null : row.end_min,
    })),
  };
}

function localErrors() {
  const body = payload();
  const errors = [];
  if (!body.character_name) errors.push(["character-name", "Character Name is required."]);
  if (!body.class_name) errors.push(["class-choices", "Class is required."]);
  if (!body.primary_role) errors.push(["role-choices", "Primary Role is required."]);
  if (!body.preferred_spec) errors.push(["preferred-spec", "Preferred Spec is required."]);
  if (!Number.isInteger(body.level) || body.level < 1 || body.level > 60) errors.push(["level", "Current Level must be a whole number from 1 to 60."]);
  if (!body.time_zone) errors.push(["tz-choices", "Time Zone is required."]);
  if (body.availability.some((row) => !row.status)) errors.push(["day-editor", "Choose Yes, Maybe, or No for every day."]);
  return errors;
}

async function save(event) {
  event.preventDefault();
  const errors = localErrors();
  showErrors(errors);
  if (errors.length) return;
  const button = document.getElementById("submit-btn");
  button.disabled = true;
  button.textContent = "Saving…";
  try {
    const editing = state.editingId != null;
    const response = await fetch(editing ? `/api/raiders/${state.editingId}` : "/api/raiders", {
      method: editing ? "PUT" : "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload()),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const fields = body.fields || {};
      const serverErrors = Object.entries(fields);
      if (response.status === 409) serverErrors.push(["character-name", body.error || "That character name is already taken."]);
      if (!serverErrors.length) serverErrors.push(["submit-btn", body.error || "Couldn’t save that character."]);
      showErrors(serverErrors.map(([key, message]) => [fieldAnchor(key), message]));
      return;
    }
    state.editingId = body.id;
    await refreshMine();
    applyRaider(body);
    const note = document.getElementById("save-note");
    note.hidden = false;
    note.textContent = "Saved. The roster updates as soon as you go back.";
    history.replaceState(null, "", `signup.html?id=${body.id}`);
  } finally {
    button.disabled = false;
    button.textContent = "Save character";
  }
}

function fieldAnchor(key) {
  if (key === "character_name") return "character-name";
  if (key === "class_name") return "class-choices";
  if (key === "primary_role") return "role-choices";
  if (key === "preferred_spec") return "preferred-spec";
  if (key === "off_spec") return "off-spec";
  if (key === "spec_notes") return "spec-notes";
  if (key === "time_zone") return "tz-choices";
  if (key === "level") return "level";
  if (key === "notes") return "notes";
  if (String(key).startsWith("availability")) return "day-editor";
  return "form-errors";
}

async function refreshMine() {
  const response = await fetch("/api/raiders/mine", { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) return;
  const body = await response.json();
  state.mine = body.raiders || [];
  renderMine();
}

async function removeCharacter() {
  if (!state.editingId) return;
  if (!confirm("Delete this character from the roster?")) return;
  const response = await fetch(`/api/raiders/${state.editingId}`, { method: "DELETE", credentials: "same-origin" });
  if (!response.ok && response.status !== 204) {
    showErrors([["delete-btn", "Couldn’t delete that character."]]);
    return;
  }
  history.replaceState(null, "", "signup.html");
  await refreshMine();
  clearForm();
}

function setStatus(day, status) {
  const row = state.availability[day];
  row.status = status;
  if (status === "No") {
    row.start_min = null;
    row.end_min = null;
  } else if (row.start_min == null || row.end_min == null) {
    row.start_min = state.slots[0]?.start_min ?? null;
    row.end_min = state.slots.at(-1)?.start_min ?? null;
  }
  renderDays();
}

function bind() {
  document.getElementById("signup-form").addEventListener("click", (event) => {
    const choice = event.target.closest("[data-group]");
    if (choice) {
      if (choice.disabled) return;
      if (choice.dataset.group === "class") state.className = choice.dataset.value;
      if (choice.dataset.group === "role") state.role = choice.dataset.value;
      if (choice.dataset.group === "zone") {
        if (choice.dataset.value === state.zone) return;
        state.zone = choice.dataset.value;
        loadSlots().then(() => renderChoices()).catch((err) => showErrors([["tz-choices", err.message]]));
      }
      renderChoices();
      return;
    }
    const dayButton = event.target.closest("[data-status]");
    if (dayButton) setStatus(Number(dayButton.dataset.day), dayButton.dataset.status);
  });
  document.getElementById("day-editor").addEventListener("change", (event) => {
    const select = event.target.closest("[data-time]");
    if (!select) return;
    const row = state.availability[Number(select.dataset.day)];
    row[select.dataset.time === "start" ? "start_min" : "end_min"] = Number(select.value);
    if (select.dataset.time === "start" && !(row.end_min > row.start_min)) {
      const next = state.slots.find((slot) => slot.start_min > row.start_min);
      row.end_min = next ? next.start_min : row.end_min;
    }
    renderDays();
  });
  document.getElementById("preferred-spec").addEventListener("change", syncSpecNotesFlag);
  document.getElementById("off-spec").addEventListener("change", syncSpecNotesFlag);
  document.getElementById("signup-form").addEventListener("submit", save);
  document.getElementById("delete-btn").addEventListener("click", removeCharacter);
  document.getElementById("mine-select").addEventListener("change", async (event) => {
    const id = event.target.value;
    document.getElementById("save-note").hidden = true;
    if (!id) {
      clearForm();
      history.replaceState(null, "", "signup.html");
      return;
    }
    const response = await fetch(`/api/raiders/${id}`, { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) {
      showErrors([["mine-select", "Couldn’t open that character."]]);
      return;
    }
    await loadSlotsForRaider(await response.json());
    history.replaceState(null, "", `signup.html?id=${id}`);
  });
}

async function loadSlotsForRaider(raider) {
  state.zone = raider.time_zone || state.zone;
  await loadSlots();
  applyRaider(raider);
}

function showAuthProblem() {
  const code = new URLSearchParams(location.search).get("auth_error");
  if (!code || !AUTH_ERRORS[code]) return;
  const box = document.getElementById("auth-error");
  document.getElementById("auth-error-text").textContent = AUTH_ERRORS[code];
  box.hidden = false;
}

function loginHref() {
  const params = new URLSearchParams(location.search);
  params.delete("auth_error");
  const search = params.toString();
  const back = `${location.pathname}${search ? `?${search}` : ""}`;
  return `/api/auth/login?return=${encodeURIComponent(back)}`;
}

async function boot() {
  showAuthProblem();
  document.getElementById("login-link").href = loginHref();
  const meResponse = await fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" });
  const meBody = meResponse.ok ? await meResponse.json() : null;
  if (!meBody || !meBody.authenticated) {
    document.getElementById("login-gate").hidden = false;
    return;
  }
  state.me = meBody;
  const metaResponse = await fetch("/api/meta", { cache: "no-store" });
  if (!metaResponse.ok) {
    document.getElementById("login-gate").hidden = false;
    document.querySelector("#login-gate h2").textContent = "The roster API isn’t reachable.";
    return;
  }
  state.meta = await metaResponse.json();
  const codes = (state.meta.time_zones || []).map((zone) => zone.code);
  state.zone = detectZone(codes);
  await loadSlots();
  await refreshMine();
  const requested = new URLSearchParams(location.search).get("id");
  if (requested) {
    const response = await fetch(`/api/raiders/${requested}`, { cache: "no-store", credentials: "same-origin" });
    if (response.ok) await loadSlotsForRaider(await response.json());
    else showErrors([["mine-select", "You can’t edit that character."]]);
  }
  const name = state.me.global_name || state.me.username;
  document.getElementById("who-line").textContent = state.me.is_officer
    ? `Signed in as ${name} · Officer`
    : `Signed in as ${name}`;
  document.getElementById("signup-form").hidden = false;
  if (!requested) renderChoices();
  renderMine();
  bind();
}

boot();

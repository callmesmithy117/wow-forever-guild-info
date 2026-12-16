"use strict";

// Prototype only. Reads the local sample file. Does not fetch the roster
// sheet and does not submit the signup form.
const DATA_URL = "data/professions.sample.json";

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

const PROFESSION_ORDER = [
  { id: "alchemy", name: "Alchemy", kind: "primary" },
  { id: "blacksmithing", name: "Blacksmithing", kind: "primary" },
  { id: "enchanting", name: "Enchanting", kind: "primary" },
  { id: "engineering", name: "Engineering", kind: "primary" },
  { id: "herbalism", name: "Herbalism", kind: "primary" },
  { id: "leatherworking", name: "Leatherworking", kind: "primary" },
  { id: "mining", name: "Mining", kind: "primary" },
  { id: "skinning", name: "Skinning", kind: "primary" },
  { id: "tailoring", name: "Tailoring", kind: "primary" },
  { id: "cooking", name: "Cooking", kind: "secondary" },
  { id: "firstaid", name: "First Aid", kind: "secondary" },
  { id: "fishing", name: "Fishing", kind: "secondary" },
];

const NOTABLE_FILTERS = [
  ["All", "All"],
  ["Armorsmith", "Armorsmith"],
  ["Weaponsmith", "Weaponsmith"],
  ["Gnomish Engineering", "Gnomish"],
  ["Goblin Engineering", "Goblin"],
  ["Dragonscale Leatherworking", "Dragonscale"],
  ["Elemental Leatherworking", "Elemental"],
  ["Tribal Leatherworking", "Tribal"],
  ["Transmute", "Transmute"],
  ["Flask", "Flask"],
];

const GATHERING = new Set(["herbalism", "mining", "skinning", "fishing"]);
const PRIVATE_KEYS = ["discord", "discordname", "discord_name", "notes", "note", "sheet", "sheeturl"];
const MATCH_LIMIT = 8;

const state = {
  skillCap: 300,
  professions: PROFESSION_ORDER.slice(),
  members: [],
  query: "",
  profession: "All",
  notable: "All",
  classFilter: "All",
  sortKey: "name",
  sortDir: "asc",
  drawer: null,
  announced: false,
};

let filtersReady = false;
let drawerReturnFocus = null;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

function classColor(name) {
  return CLASS_COLORS[name] || "#d4af37";
}

function classText(name) {
  if (name === "Shaman") return "#63B3FF";
  return CLASS_COLORS[name] || "#ebe6da";
}

function professionById(id) {
  return state.professions.find((profession) => profession.id === id) || null;
}

function professionName(id) {
  const profession = professionById(id);
  return profession ? profession.name : id;
}

function normalizeText(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function textMatches(value, query) {
  const hay = normalizeText(value);
  const needle = normalizeText(query);
  if (!needle || !hay) return false;
  if (hay.includes(needle)) return true;
  const words = needle.split(" ").filter(Boolean);
  if (words.length < 2) return false;
  return words.every((word) => hay.includes(word));
}

function asRecipeList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const recipes = [];
  for (const entry of value) {
    const recipe = String(entry || "").trim();
    const key = recipe.toLowerCase();
    if (!recipe || seen.has(key)) continue;
    seen.add(key);
    recipes.push(recipe);
  }
  return recipes;
}

function normalizeCraft(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id || "").trim();
  const known = professionById(id);
  if (!known) return null;
  const skill = Number(raw.skill);
  if (!Number.isInteger(skill) || skill < 1 || skill > state.skillCap) return null;
  const specialization = String(raw.specialization || "").trim();
  const notable = Array.isArray(raw.notable)
    ? raw.notable.map((tag) => String(tag || "").trim()).filter(Boolean)
    : [];
  return {
    id,
    name: known.name,
    kind: known.kind,
    skill,
    specialization: specialization || "",
    notable,
    recipes: asRecipeList(raw.recipes),
  };
}

function rejectPrivate(raw, label) {
  if (!raw || typeof raw !== "object") return;
  for (const key of Object.keys(raw)) {
    if (!PRIVATE_KEYS.includes(key.toLowerCase())) continue;
    const value = raw[key];
    if (value != null && String(value).trim()) {
      throw new Error(`${label} includes a private field and cannot be shown.`);
    }
  }
}

function normalizeMembers(data) {
  if (!Array.isArray(data.members)) throw new Error("The example file has no members list.");
  const members = [];
  const seen = new Set();
  for (const raw of data.members) {
    if (!raw || typeof raw !== "object") continue;
    rejectPrivate(raw, "Sample data");
    const name = String(raw.name || "").trim();
    const className = String(raw.class || "").trim();
    if (!name || !className) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const crafts = (Array.isArray(raw.crafts) ? raw.crafts : []).map(normalizeCraft).filter(Boolean);
    members.push({ name, className, crafts });
  }
  return members;
}

function primaryCrafts(member) {
  return member.crafts.filter((craft) => craft.kind === "primary");
}

function craftMatchesNotable(craft, id) {
  if (id === "All") return true;
  if (craft.notable.includes(id)) return true;
  if (!craft.specialization) return false;
  if (id === "Weaponsmith") return craft.specialization.startsWith("Weaponsmith");
  return craft.specialization === id;
}

function memberMatches(member) {
  if (state.profession !== "All" && !member.crafts.some((craft) => craft.id === state.profession)) return false;
  if (state.notable !== "All" && !member.crafts.some((craft) => craftMatchesNotable(craft, state.notable))) return false;
  if (state.classFilter !== "All" && member.className !== state.classFilter) return false;
  const query = state.query.trim();
  if (!query) return true;
  const fields = [member.name, member.className];
  for (const craft of member.crafts) {
    fields.push(craft.name, craft.specialization, ...craft.notable, ...craft.recipes);
  }
  return fields.some((field) => textMatches(field, query));
}

function notableKey(member) {
  const bits = [];
  for (const craft of member.crafts) {
    if (craft.specialization) bits.push(craft.specialization);
    bits.push(...craft.notable);
  }
  return bits.join(" ").toLowerCase();
}

function compareMembers(a, b) {
  const dir = state.sortDir === "desc" ? -1 : 1;
  let cmp = 0;
  if (state.sortKey === "name") cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  else if (state.sortKey === "class") cmp = a.className.localeCompare(b.className, undefined, { sensitivity: "base" });
  else if (state.sortKey === "notable") cmp = notableKey(a).localeCompare(notableKey(b), undefined, { sensitivity: "base" });
  else if (state.sortKey === "prof1" || state.sortKey === "prof2") {
    const index = state.sortKey === "prof1" ? 0 : 1;
    const aCraft = primaryCrafts(a)[index];
    const bCraft = primaryCrafts(b)[index];
    if (!aCraft && !bCraft) cmp = 0;
    else if (!aCraft) return 1;
    else if (!bCraft) return -1;
    else cmp = aCraft.skill - bCraft.skill || aCraft.name.localeCompare(bCraft.name, undefined, { sensitivity: "base" });
  }
  if (cmp !== 0) return cmp * dir;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

function visibleMembers() {
  return state.members.filter(memberMatches).slice().sort(compareMembers);
}

function professionStats(id) {
  const holders = [];
  for (const member of state.members) {
    const craft = member.crafts.find((entry) => entry.id === id);
    if (craft) holders.push({ member, craft });
  }
  holders.sort((a, b) => b.craft.skill - a.craft.skill || a.member.name.localeCompare(b.member.name, undefined, { sensitivity: "base" }));
  const skills = holders.map((holder) => holder.craft.skill);
  const atCap = skills.filter((skill) => skill >= state.skillCap).length;
  const avg = skills.length ? Math.round(skills.reduce((sum, skill) => sum + skill, 0) / skills.length) : 0;
  return { holders, skills, atCap, avg };
}

function countNotable(id) {
  if (id === "All") return state.members.length;
  return state.members.filter((member) => member.crafts.some((craft) => craftMatchesNotable(craft, id))).length;
}

function countClass(name) {
  if (name === "All") return state.members.length;
  return state.members.filter((member) => member.className === name).length;
}

function recipeIndex(query) {
  const needle = normalizeText(query);
  if (needle.length < 2) return [];
  const map = new Map();
  for (const member of state.members) {
    for (const craft of member.crafts) {
      for (const recipe of craft.recipes) {
        if (!textMatches(recipe, query)) continue;
        if (!map.has(recipe)) map.set(recipe, []);
        const crafters = map.get(recipe);
        if (!crafters.some((entry) => entry.member.name === member.name)) {
          crafters.push({ member, craft });
        }
      }
    }
  }
  return [...map.entries()]
    .map(([name, crafters]) => ({ name, crafters }))
    .sort((a, b) => b.crafters.length - a.crafters.length || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

function findMember(name) {
  const key = String(name || "").toLowerCase();
  return state.members.find((member) => member.name.toLowerCase() === key) || null;
}

function skillHtml(skill) {
  const maxed = skill >= state.skillCap ? " is-max" : "";
  return `<span class="skill-num${maxed}">${skill}</span><span class="skill-cap">/${state.skillCap}</span>`;
}

function profCell(craft) {
  if (!craft) return "—";
  return `<span class="prof-cell"><span class="spec-main">${esc(craft.name)}</span><span class="skill-line">${skillHtml(craft.skill)}</span></span>`;
}

function badge(label) {
  return `<span class="spec-badge">${esc(label)}</span>`;
}

function notableRecipes(member) {
  const all = [];
  for (const craft of member.crafts) {
    for (const recipe of craft.recipes) all.push({ recipe, craft });
  }
  if (state.query.trim()) return all.filter((entry) => textMatches(entry.recipe, state.query));
  const crafted = all.filter((entry) => !GATHERING.has(entry.craft.id));
  const primary = crafted.filter((entry) => entry.craft.kind === "primary");
  return primary.length ? primary : crafted;
}

function notableHtml(member) {
  const badges = [];
  const seen = new Set();
  for (const craft of member.crafts) {
    const labels = [];
    if (craft.specialization) labels.push(craft.specialization);
    labels.push(...craft.notable);
    for (const label of labels) {
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      badges.push(badge(label));
    }
  }
  const pool = notableRecipes(member);
  const recipes = pool.slice(0, state.query.trim() ? 4 : 2);
  const extra = pool.length - recipes.length;
  const links = recipes.map((entry) => (
    `<button type="button" class="recipe-link" data-recipe="${esc(entry.recipe)}">${esc(entry.recipe)}</button>`
  ));
  if (extra > 0) {
    links.push(`<button type="button" class="recipe-more" data-member="${esc(member.name)}">+${extra}</button>`);
  }
  if (!badges.length && !links.length) return "—";
  return `<div class="notable">${badges.length ? `<div class="badge-row">${badges.join("")}</div>` : ""}${links.length ? `<div class="recipe-links">${links.join("")}</div>` : ""}</div>`;
}

function characterButton(member) {
  return `<button type="button" class="char-button" data-member="${esc(member.name)}"><span class="char-name" style="color:${classText(member.className)}"><span class="swatch" style="background:${classColor(member.className)}"></span>${esc(member.name)}</span></button>`;
}

function capLine(stats) {
  if (!stats.holders.length) return "No one in this sample";
  if (stats.atCap === stats.holders.length) return `All at ${state.skillCap}`;
  if (!stats.atCap) return `None at ${state.skillCap}`;
  return `${stats.atCap} at ${state.skillCap}`;
}

function renderOverview() {
  const fill = (kind, elementId) => {
    const professions = state.professions.filter((profession) => profession.kind === kind);
    document.getElementById(elementId).innerHTML = professions.map((profession) => {
      const stats = professionStats(profession.id);
      const width = stats.holders.length ? Math.min(100, (stats.avg / state.skillCap) * 100) : 0;
      const shown = stats.skills.slice(0, 6);
      const overflow = stats.skills.length - shown.length;
      const numbers = shown.map((skill) => {
        const maxed = skill >= state.skillCap ? " is-max" : "";
        return `<span class="skill-num${maxed}">${skill}</span>`;
      }).join("");
      const more = overflow > 0 ? `+${overflow}` : "";
      const cap = stats.holders.length ? `/${state.skillCap}` : "";
      const suffix = more || cap ? `<span class="prof-skill-more">${esc(`${more}${more && cap ? " " : ""}${cap}`)}</span>` : "";
      const skillLabel = stats.skills.length
        ? `Skills out of ${state.skillCap}: ${stats.skills.join(", ")}. ${capLine(stats)}.`
        : "No one in this sample.";
      const active = state.drawer && state.drawer.view === "profession" && state.drawer.id === profession.id;
      return `<button type="button" class="prof-card${active ? " is-active" : ""}" role="listitem" data-profession="${esc(profession.id)}" data-count="${stats.holders.length}" data-at-cap="${stats.atCap}" data-avg="${stats.avg}" aria-label="${esc(profession.name)}, ${stats.holders.length} ${stats.holders.length === 1 ? "member" : "members"}. ${esc(skillLabel)} Show who has it.">
        <span class="prof-card-top"><span class="prof-name">${esc(profession.name)}</span><span class="prof-count">${stats.holders.length}</span></span>
        <span class="prof-skills">${numbers}${suffix}</span>
        <span class="skill-track" aria-hidden="true"><span class="skill-fill" style="width:${width}%"></span></span>
        <span class="prof-meta">${esc(capLine(stats))}</span>
      </button>`;
    }).join("");
  };
  fill("primary", "primary-grid");
  fill("secondary", "secondary-grid");
}

function pill(attrs, label, count, checked, swatch) {
  const dot = swatch ? `<span class="swatch" style="background:${swatch}"></span>` : "";
  return `<button type="button" role="radio" ${attrs} aria-checked="${checked ? "true" : "false"}">${dot}${esc(label)} <span class="pill-count">${count}</span></button>`;
}

function renderFilters() {
  const professionButtons = [pill(`data-profession-filter="All"`, "All", state.members.length, state.profession === "All", "")]
    .concat(state.professions.map((profession) => {
      const count = professionStats(profession.id).holders.length;
      return pill(`data-profession-filter="${esc(profession.id)}"`, profession.name, count, state.profession === profession.id, "");
    }));
  document.getElementById("profession-filters").innerHTML = professionButtons.join("");

  document.getElementById("notable-filters").innerHTML = NOTABLE_FILTERS.map(([id, label]) => (
    pill(`data-notable-filter="${esc(id)}"`, label, countNotable(id), state.notable === id, "")
  )).join("");

  const classes = CLASS_ORDER.slice();
  for (const member of state.members) {
    if (member.className && !classes.includes(member.className)) classes.push(member.className);
  }
  document.getElementById("class-filters").innerHTML = [pill(`data-class-filter="All"`, "All", state.members.length, state.classFilter === "All", "")]
    .concat(classes.map((name) => pill(`data-class-filter="${esc(name)}"`, name, countClass(name), state.classFilter === name, classColor(name))))
    .join("");
  filtersReady = true;
}

function syncFilters() {
  for (const button of document.querySelectorAll("[data-profession-filter]")) {
    button.setAttribute("aria-checked", button.dataset.professionFilter === state.profession ? "true" : "false");
  }
  for (const button of document.querySelectorAll("[data-notable-filter]")) {
    button.setAttribute("aria-checked", button.dataset.notableFilter === state.notable ? "true" : "false");
  }
  for (const button of document.querySelectorAll("[data-class-filter]")) {
    button.setAttribute("aria-checked", button.dataset.classFilter === state.classFilter ? "true" : "false");
  }
}

function renderMatches() {
  const box = document.getElementById("craft-matches");
  const hint = document.getElementById("search-hint");
  const query = state.query.trim();
  if (hint) hint.hidden = Boolean(query);
  const matches = recipeIndex(query);
  if (!matches.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const shown = matches.slice(0, MATCH_LIMIT);
  const more = matches.length > shown.length
    ? `<p class="match-note">Showing ${shown.length} of ${matches.length} matches.</p>`
    : "";
  box.hidden = false;
  box.innerHTML = `<p class="filter-label">Who can make it</p><div class="pills">${shown.map((match) => (
    `<button type="button" class="recipe-chip" data-recipe="${esc(match.name)}">${esc(match.name)} <span class="pill-count">${match.crafters.length}</span></button>`
  )).join("")}</div>${more}`;
}

function renderMembers() {
  const visible = visibleMembers();
  const filtered = visible.length !== state.members.length
    || state.query.trim()
    || state.profession !== "All"
    || state.notable !== "All"
    || state.classFilter !== "All";
  const showing = document.getElementById("showing");
  showing.textContent = state.members.length
    ? (filtered ? `Showing ${visible.length} of ${state.members.length}` : `${state.members.length} example crafters`)
    : "";

  document.getElementById("list-empty").hidden = visible.length !== 0;
  document.getElementById("table-wrap").hidden = visible.length === 0;
  document.getElementById("member-cards").hidden = visible.length === 0;

  const keys = ["name", "class", "prof1", "prof2", "notable"];
  document.querySelectorAll(".prof-table th").forEach((th, index) => {
    const active = keys[index] === state.sortKey;
    th.setAttribute("aria-sort", active ? (state.sortDir === "asc" ? "ascending" : "descending") : "none");
    const button = th.querySelector("button");
    const label = button.dataset.label || button.textContent.replace(/[↑↓]\s*$/, "").trim();
    button.dataset.label = label;
    button.textContent = active ? `${label} ${state.sortDir === "asc" ? "↑" : "↓"}` : label;
  });

  document.getElementById("member-body").innerHTML = visible.map((member) => {
    const primaries = primaryCrafts(member);
    return `<tr data-character="${esc(member.name)}">
      <td>${characterButton(member)}</td>
      <td><span class="class-name" style="color:${classText(member.className)}">${esc(member.className)}</span></td>
      <td>${profCell(primaries[0])}</td>
      <td>${profCell(primaries[1])}</td>
      <td>${notableHtml(member)}</td>
    </tr>`;
  }).join("");

  document.getElementById("member-cards").innerHTML = visible.map((member) => {
    const primaries = primaryCrafts(member);
    const rows = [primaries[0], primaries[1]].filter(Boolean).map((craft) => (
      `<div><dt>${esc(craft.name)}</dt><dd>${skillHtml(craft.skill)}</dd></div>`
    )).join("");
    return `<article class="raider-card" data-character="${esc(member.name)}" style="--class:${classColor(member.className)}">
      <div class="card-top">
        <div>
          ${characterButton(member)}
          <p class="card-sub" style="color:${classText(member.className)}">${esc(member.className)}</p>
        </div>
      </div>
      <dl class="craft-pair">${rows}</dl>
      ${notableHtml(member)}
    </article>`;
  }).join("");

  const status = document.getElementById("search-status");
  if (state.announced && status) {
    const recipes = recipeIndex(state.query).length;
    const recipeText = normalizeText(state.query).length >= 2
      ? ` ${recipes} recipe match${recipes === 1 ? "" : "es"}.`
      : "";
    status.textContent = `Showing ${visible.length} of ${state.members.length} example crafters.${recipeText}`;
  }
  state.announced = true;
}

function classPills(members) {
  const counts = new Map();
  for (const member of members) counts.set(member.className, (counts.get(member.className) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => CLASS_ORDER.indexOf(a[0]) - CLASS_ORDER.indexOf(b[0]) || a[0].localeCompare(b[0]))
    .map(([name, count]) => `<span class="drawer-pill"><span class="swatch" style="background:${classColor(name)}"></span>${esc(name)} <b>${count}</b></span>`)
    .join("");
}

function holderRow(member, craft, preview) {
  const spec = [craft.specialization, ...craft.notable].filter(Boolean).join(" · ");
  const line = preview.length ? preview.slice(0, 3).join(" · ") : (GATHERING.has(craft.id) ? "No highlighted nodes" : "No notable recipes in this sample");
  return `<li class="drawer-raider" style="--class:${classColor(member.className)}">
    <div class="drawer-raider-main">
      ${characterButton(member)}
      <span class="drawer-level">${skillHtml(craft.skill)}</span>
    </div>
    <p class="drawer-meta">${esc(member.className)}${spec ? ` · ${esc(spec)}` : ""}</p>
    <p class="drawer-window">${esc(line)}</p>
  </li>`;
}

function renderDrawer() {
  const drawer = state.drawer;
  const title = document.getElementById("drawer-title");
  const count = document.getElementById("drawer-count");
  const pills = document.getElementById("drawer-pills");
  const body = document.getElementById("drawer-body");
  const back = document.getElementById("drawer-back");
  title.style.color = "";
  if (!drawer) {
    title.textContent = "";
    count.textContent = "";
    pills.innerHTML = "";
    body.innerHTML = "";
    back.hidden = true;
    return;
  }
  if (drawer.back) {
    back.hidden = false;
    const label = drawer.back.view === "profession"
      ? professionName(drawer.back.id)
      : drawer.back.name;
    back.textContent = `← ${label}`;
  } else {
    back.hidden = true;
    back.textContent = "Back";
  }

  if (drawer.view === "profession") {
    const stats = professionStats(drawer.id);
    const profession = professionById(drawer.id);
    title.textContent = profession ? profession.name : drawer.id;
    const people = stats.holders.length;
    count.textContent = people
      ? `${people} ${people === 1 ? "member" : "members"} · avg ${stats.avg}/${state.skillCap}`
      : "No one in this sample";
    pills.innerHTML = classPills(stats.holders.map((holder) => holder.member));
    body.innerHTML = stats.holders.length
      ? `<ul class="drawer-list">${stats.holders.map((holder) => holderRow(holder.member, holder.craft, holder.craft.recipes)).join("")}</ul>`
      : `<p class="drawer-empty">No one in this sample has it.</p>`;
    body.scrollTop = 0;
    return;
  }

  if (drawer.view === "recipe") {
    const match = recipeIndex(drawer.name).find((entry) => entry.name.toLowerCase() === drawer.name.toLowerCase());
    const crafters = match ? match.crafters : [];
    title.textContent = drawer.name;
    count.textContent = crafters.length
      ? `${crafters.length} ${crafters.length === 1 ? "crafter" : "crafters"}`
      : "No crafter in this sample";
    pills.innerHTML = classPills(crafters.map((entry) => entry.member));
    body.innerHTML = crafters.length
      ? `<ul class="drawer-list">${crafters.map((entry) => holderRow(entry.member, entry.craft, [entry.craft.name])).join("")}</ul>`
      : `<p class="drawer-empty">No one in this sample can make that.</p>`;
    body.scrollTop = 0;
    return;
  }

  const member = findMember(drawer.name);
  if (!member) {
    title.textContent = "Unknown character";
    count.textContent = "";
    pills.innerHTML = "";
    body.innerHTML = `<p class="drawer-empty">That example character is not in the sample file.</p>`;
    return;
  }
  title.textContent = member.name;
  title.style.color = classText(member.className);
  count.textContent = member.className;
  const specLabels = [];
  for (const craft of member.crafts) {
    if (craft.specialization) specLabels.push(craft.specialization);
    specLabels.push(...craft.notable);
  }
  pills.innerHTML = specLabels.map((label) => `<span class="drawer-pill">${esc(label)}</span>`).join("");
  body.innerHTML = member.crafts.map((craft) => {
    const width = Math.min(100, (craft.skill / state.skillCap) * 100);
    const verb = GATHERING.has(craft.id) ? "Can gather" : "Can craft";
    const tags = [craft.specialization, ...craft.notable].filter(Boolean);
    const recipes = craft.recipes.length
      ? `<p class="craft-kicker">${verb}</p><ul class="recipe-menu">${craft.recipes.map((recipe) => (
        `<li><button type="button" data-recipe="${esc(recipe)}">${esc(recipe)}</button></li>`
      )).join("")}</ul>`
      : `<p class="drawer-meta">${GATHERING.has(craft.id) ? "No highlighted nodes in this sample." : "No notable recipes in this sample."}</p>`;
    return `<section class="drawer-group">
      <h4>${esc(craft.name)}</h4>
      <p class="drawer-skill">${skillHtml(craft.skill)}</p>
      <div class="skill-track" aria-hidden="true"><span class="skill-fill" style="width:${width}%"></span></div>
      ${tags.length ? `<div class="badge-row">${tags.map(badge).join("")}</div>` : ""}
      ${recipes}
    </section>`;
  }).join("") || `<p class="drawer-empty">No professions listed.</p>`;
  const missing = state.professions
    .filter((profession) => profession.kind === "secondary" && !member.crafts.some((craft) => craft.id === profession.id))
    .map((profession) => profession.name);
  if (missing.length) {
    body.innerHTML += `<p class="drawer-meta drawer-missing">Not listed: ${esc(missing.join(", "))}. A blank secondary skill means this example left it out.</p>`;
  }
  body.scrollTop = 0;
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
  if (!open) state.drawer = null;
}

function openView(view, trigger) {
  const drawer = document.getElementById("heat-drawer");
  const wasOpen = drawer.classList.contains("is-open");
  if (!wasOpen) drawerReturnFocus = trigger || document.activeElement;
  state.drawer = view;
  renderDrawer();
  setDrawerOpen(true);
  renderOverview();
  const heading = document.getElementById("drawer-title");
  heading.tabIndex = -1;
  if (wasOpen) heading.focus();
  else document.getElementById("drawer-close").focus();
}

function snapshotDrawer() {
  if (!state.drawer) return null;
  return {
    view: state.drawer.view,
    id: state.drawer.id,
    name: state.drawer.name,
    back: state.drawer.back || null,
  };
}

function closeDrawer() {
  const drawer = document.getElementById("heat-drawer");
  if (!drawer.classList.contains("is-open")) return;
  const back = drawerReturnFocus;
  const profession = back && back.dataset ? back.dataset.profession || "" : "";
  const memberName = back && back.dataset ? back.dataset.member || "" : "";
  setDrawerOpen(false);
  renderOverview();
  if (back && document.contains(back)) {
    back.focus();
    return;
  }
  if (profession && window.CSS && CSS.escape) {
    const card = document.querySelector(`[data-profession="${CSS.escape(profession)}"]`);
    if (card) card.focus();
    return;
  }
  if (memberName && window.CSS && CSS.escape) {
    const button = document.querySelector(`#member-body [data-member="${CSS.escape(memberName)}"], #member-cards [data-member="${CSS.escape(memberName)}"]`);
    if (button) button.focus();
  }
}

function render() {
  renderOverview();
  if (!filtersReady) renderFilters();
  else syncFilters();
  renderMatches();
  renderMembers();
}

function onSort(key) {
  if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
  else {
    state.sortKey = key;
    state.sortDir = key === "prof1" || key === "prof2" ? "desc" : "asc";
  }
  renderMembers();
}

function showError(message) {
  document.getElementById("content").hidden = true;
  const panel = document.getElementById("error");
  panel.hidden = false;
  document.getElementById("error-text").textContent = message;
}

async function loadSample() {
  try {
    const response = await fetch(`${DATA_URL}?cb=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error("The example file didn’t load.");
    const data = await response.json();
    rejectPrivate(data, "Sample data");
    if (!data || data.sample !== true) throw new Error("This file is not marked as sample data.");
    const cap = Number(data.skillCap);
    state.skillCap = Number.isInteger(cap) && cap > 0 ? cap : 300;
    if (Array.isArray(data.professions) && data.professions.length) {
      const byId = new Map(data.professions.map((profession) => [profession.id, profession]));
      state.professions = PROFESSION_ORDER.map((profession) => {
        const fromFile = byId.get(profession.id);
        return fromFile && fromFile.name ? { id: profession.id, name: String(fromFile.name), kind: profession.kind } : profession;
      });
    }
    state.members = normalizeMembers(data);
    document.getElementById("error").hidden = true;
    document.getElementById("content").hidden = false;
    filtersReady = false;
    render();
  } catch (err) {
    showError(err && err.message ? err.message : "The example file didn’t load.");
  }
}

function bind() {
  document.getElementById("primary-grid").addEventListener("click", (event) => {
    const card = event.target.closest("[data-profession]");
    if (!card) return;
    openView({ view: "profession", id: card.dataset.profession, back: null }, card);
  });
  document.getElementById("secondary-grid").addEventListener("click", (event) => {
    const card = event.target.closest("[data-profession]");
    if (!card) return;
    openView({ view: "profession", id: card.dataset.profession, back: null }, card);
  });
  document.getElementById("profession-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-profession-filter]");
    if (!button) return;
    state.profession = button.dataset.professionFilter;
    render();
  });
  document.getElementById("notable-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-notable-filter]");
    if (!button) return;
    state.notable = button.dataset.notableFilter;
    render();
  });
  document.getElementById("class-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-class-filter]");
    if (!button) return;
    state.classFilter = button.dataset.classFilter;
    render();
  });
  document.getElementById("search").addEventListener("input", (event) => {
    state.query = event.target.value;
    render();
  });
  document.querySelector(".prof-table thead").addEventListener("click", (event) => {
    const button = event.target.closest("[data-sort]");
    if (!button) return;
    onSort(button.dataset.sort);
  });

  const openFromList = (event) => {
    const recipe = event.target.closest("[data-recipe]");
    if (recipe) {
      openView({ view: "recipe", name: recipe.dataset.recipe, back: null }, recipe);
      return;
    }
    const member = event.target.closest("[data-member]");
    if (!member) return;
    openView({ view: "member", name: member.dataset.member, back: null }, member);
  };
  document.getElementById("member-body").addEventListener("click", openFromList);
  document.getElementById("member-cards").addEventListener("click", openFromList);
  document.getElementById("craft-matches").addEventListener("click", openFromList);

  document.getElementById("drawer-body").addEventListener("click", (event) => {
    const recipe = event.target.closest("[data-recipe]");
    if (recipe) {
      openView({ view: "recipe", name: recipe.dataset.recipe, back: snapshotDrawer() }, recipe);
      return;
    }
    const member = event.target.closest("[data-member]");
    if (!member) return;
    openView({ view: "member", name: member.dataset.member, back: snapshotDrawer() }, member);
  });
  document.getElementById("drawer-back").addEventListener("click", () => {
    if (!state.drawer || !state.drawer.back) return;
    state.drawer = state.drawer.back;
    renderDrawer();
    renderOverview();
    const heading = document.getElementById("drawer-title");
    heading.tabIndex = -1;
    heading.focus();
  });
  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.getElementById("retry").addEventListener("click", loadSample);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDrawer();
  });
}

bind();
loadSample();

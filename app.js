
import {
  COUNTRIES,
  START_YEAR,
  INITIAL_MINISTERS,
  MINISTER_ROLES,
  POLICY_DATA,
  EVENT_TEMPLATES
} from "./data.js";

import {
  initialiseMap,
  updateMapGameState,
  markTerritorialChange
} from "./map.js";

import { createLocalAdviser } from "./ai.js";

"use strict";

const $ = id => document.getElementById(id);
const clamp = (v, min, max) => Math.max(min, Math.min(max, Number(v) || 0));
const rand = (min, max) => Math.random() * (max - min) + min;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

const SAVE_KEY = "worldstate_save_v2";

let game = null;
let pendingEvent = null;
let selectedPolicy = null;
let mapStarted = false;
let activeTab = "overview";
let aiAdviser = null;
let aiBusy = false;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function fmt(value, decimals = 1) {
  return Number(value || 0).toFixed(decimals);
}

function dateString() {
  return new Date(game.year, game.month - 1, 1)
    .toLocaleString("en", { month: "long", year: "numeric" });
}

function activity(message) {
  game.activity.unshift({
    message,
    date: dateString()
  });

  game.activity = game.activity.slice(0, 80);
}

function notify(message) {
  const notification = $("notification");
  if (!notification) return;

  notification.textContent = message;
  notification.classList.remove("hidden");

  clearTimeout(notify.timer);

  notify.timer = setTimeout(() => {
    notification.classList.add("hidden");
  }, 3500);
}

function text(id, value) {
  if ($(id)) $(id).textContent = value;
}

function html(id, value) {
  if ($(id)) $(id).innerHTML = value;
}

/* =========================
   GAME CREATION
========================= */

function makeGame(code) {
  const country = COUNTRIES[code];
  if (!country) return null;

  return {
    countryCode: code,
    countryName: country.name,

    month: 1,
    year: START_YEAR,
    monthNumber: 0,

    leader: country.leader,
    role: "Head of Government",
    party: country.party,

    economy: {
      gdp: country.gdp,
      inflation: country.inflation,
      unemployment: country.unemployment,
      debt: country.debt,
      approval: country.approval,
      treasury: country.treasury,
      trade: country.trade,
      growth: 1.5,
      budgetBalance: 0,
      publicServices: 60,
      infrastructure: 50,
      industry: 50,
      education: 50,
      healthcare: 50
    },

    politics: {
      approval: country.approval,
      stability: country.stability,
      parliament: country.parliament,
      oppositionStrength: 40,
      corruption: 20,
      publicTrust: 50,
      protests: 0,
      lastElection: 0,
      electionCycle: country.electionCycle,
      midterm: !!country.midterm,
      governmentStatus: "In office",
      electionResults: []
    },

    government: {
      ministers: structuredClone(INITIAL_MINISTERS),

      budget: {
        defence: 15,
        healthcare: 20,
        education: 15,
        infrastructure: 15,
        welfare: 15,
        industry: 10,
        reserve: 10
      }
    },

    diplomacy: {
      relations: structuredClone(country.relations || {}),
      sanctions: [],
      tradeAgreements: [],
      internationalStanding: 50
    },

    military: {
      readiness: 55,
      morale: 65,
      defenceCapacity: 50
    },

    territories: {
      controlled: [],
      disputed: [],
      lost: []
    },

    policies: [],
    events: [],
    activity: [],

    flags: {
      opposition: false,
      gameOver: false
    }
  };
}

/* =========================
   INITIALISATION
========================= */

function initialise() {
  aiAdviser = createLocalAdviser({
    onStatus: message => text("aiStatus", message)
  });

  text("aiStatus", "Local AI downloads when first used");

  const countrySelect = $("countrySelect");

  if (!countrySelect) {
    console.error("WORLDSTATE: countrySelect element is missing.");
    return;
  }

  countrySelect.innerHTML = Object.entries(COUNTRIES)
    .map(([code, country]) => `
      <option value="${code}">
        ${esc(country.flag)} ${esc(country.name)}
      </option>
    `)
    .join("");

  countrySelect.addEventListener("change", previewCountry);

  $("startButton")?.addEventListener("click", startGame);
  $("nextTurnButton")?.addEventListener("click", nextMonth);
  $("saveGame")?.addEventListener("click", saveGame);
  $("loadGame")?.addEventListener("click", loadGame);
  $("newGame")?.addEventListener("click", newGame);
  $("applyBudget")?.addEventListener("click", applyBudget);
  $("sendChat")?.addEventListener("click", sendChat);

  $("chatInput")?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendChat();
    }
  });

  $("navigation")?.addEventListener("click", event => {
    const button = event.target.closest("[data-tab]");
    if (button) switchTab(button.dataset.tab);
  });

  document.addEventListener("click", handleActions);

  previewCountry();
}

function previewCountry() {
  const country = COUNTRIES[$("countrySelect").value];
  if (!country) return;

  html("countryPreview", `
    <h3>${esc(country.flag)} ${esc(country.name)}</h3>
    <p>${esc(country.system)}</p>
    <p>Leader: ${esc(country.leader)}</p>
    <p>Governing party: ${esc(country.party)}</p>
  `);
}

function startGame() {
  game = makeGame($("countrySelect").value);
  if (!game) return;

  pendingEvent = null;
  selectedPolicy = null;
  mapStarted = false;

  $("setupScreen")?.classList.add("hidden");
  $("gameScreen")?.classList.remove("hidden");

  activity(`You formed a government in ${game.countryName}.`);

  renderAll();
  notify(`Simulation started: ${game.countryName}`);
}

/* =========================
   SAVE / LOAD
========================= */

function saveGame() {
  if (!game) return;

  localStorage.setItem(SAVE_KEY, JSON.stringify(game));
  notify("Game saved.");
}

function loadGame() {
  const raw = localStorage.getItem(SAVE_KEY);

  if (!raw) {
    notify("No saved game found.");
    return;
  }

  try {
    game = JSON.parse(raw);

    pendingEvent = null;
    mapStarted = false;

    $("setupScreen")?.classList.add("hidden");
    $("gameScreen")?.classList.remove("hidden");

    renderAll();
    notify("Saved game loaded.");
  } catch (error) {
    console.error(error);
    notify("Save could not be loaded.");
  }
}

function newGame() {
  if (!confirm("Start a new simulation?")) return;

  game = null;
  pendingEvent = null;
  selectedPolicy = null;
  mapStarted = false;

  $("gameScreen")?.classList.add("hidden");
  $("setupScreen")?.classList.remove("hidden");
}

/* =========================
   NAVIGATION
========================= */

function switchTab(tab) {
  if (!game) return;

  activeTab = tab;

  document.querySelectorAll(".tab-panel").forEach(panel => {
    panel.classList.add("hidden");
  });

  $(`tab-${tab}`)?.classList.remove("hidden");

  document.querySelectorAll("[data-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });

  if (tab === "map") {
    if (!mapStarted) {
      mapStarted = true;

      initialiseMap(game, (code, name) => {
        if (code !== game.countryCode) {
          text("mapCountryName", name);
          text(
            "mapCountryInfo",
            `Foreign country: ${name}. Diplomatic relations can be managed from the diplomacy tab.`
          );
        }
      });
    } else {
      updateMapGameState(game);
    }
  }
}

/* =========================
   BUTTON ACTIONS
========================= */

function handleActions(event) {
  const policy = event.target.closest("[data-policy]");

  if (policy) {
    selectPolicy(policy.dataset.policy);
    return;
  }

  if (event.target.closest("#implementPolicy")) {
    implementPolicy();
    return;
  }

  const diplomacy = event.target.closest("[data-diplomacy]");

  if (diplomacy) {
    diplomaticAction(diplomacy.dataset.diplomacy);
    return;
  }

  /*
    IMPORTANT FIX:
    Find the exact event using its unique ID.
    This prevents choosing an option on the wrong event.
  */

  const eventChoice = event.target.closest("[data-event-choice]");

  if (eventChoice) {
    const eventId = eventChoice.dataset.eventId;

    const selectedEvent = game.events.find(item =>
      item.id === eventId && !item.resolved
    );

    if (!selectedEvent) {
      notify("This event has already been resolved.");
      return;
    }

    pendingEvent = selectedEvent;

    resolveEvent(Number(eventChoice.dataset.eventChoice));
    return;
  }

  const dismiss = event.target.closest("[data-dismiss]");

  if (dismiss) {
    dismissMinister(Number(dismiss.dataset.dismiss));
    return;
  }

  if (event.target.closest("#appointMinister")) {
    appointMinister();
    return;
  }

  const goto = event.target.closest("[data-goto]");

  if (goto) {
    switchTab(goto.dataset.goto);
  }
}

/* =========================
   MONTHLY SIMULATION
========================= */

function nextMonth() {
  if (!game) return;

  if (game.flags.gameOver) {
    notify("This simulation has ended.");
    return;
  }

  if (pendingEvent) {
    notify("Resolve the current decision first.");
    switchTab("events");
    return;
  }

  game.monthNumber++;
  game.month++;

  if (game.month > 12) {
    game.month = 1;
    game.year++;
  }

  simulateEconomy();
  simulatePolitics();
  simulateDiplomacy();
  simulateMilitary();

  updateActivePolicies();
  elections();
  generateMonthlyEvents();

  activity(`Monthly government report: ${dateString()}.`);

  renderAll();

  localStorage.setItem(SAVE_KEY, JSON.stringify(game));
}

/* =========================
   ECONOMY
========================= */

function simulateEconomy() {
  const economy = game.economy;
  const budget = game.government.budget;

  const growthBoost = game.policies.reduce(
    (total, policy) => total + policy.growth,
    0
  );

  const investment =
    budget.infrastructure * 0.009 +
    budget.education * 0.006 +
    budget.industry * 0.012;

  economy.growth = clamp(
    1.2 +
    investment +
    growthBoost -
    economy.inflation * 0.12 -
    game.diplomacy.sanctions.length * 0.3 +
    rand(-0.3, 0.3),
    -8,
    10
  );

  economy.gdp *= 1 + economy.growth / 1200;

  economy.inflation = clamp(
    economy.inflation +
    budget.welfare * 0.008 +
    budget.infrastructure * 0.004 -
    budget.reserve * 0.025 +
    rand(-0.12, 0.12),
    -1,
    40
  );

  economy.unemployment = clamp(
    economy.unemployment -
    (
      budget.industry * 0.012 +
      budget.infrastructure * 0.006 +
      economy.growth * 0.05
    ) * 0.08 +
    rand(-0.08, 0.08),
    1,
    35
  );

  const income = economy.gdp * 0.015 + economy.trade * 0.002;
  const spending = Object.values(budget).reduce((a, b) => a + b, 0);
  const costs = economy.gdp * (spending / 100) * 0.012;

  economy.budgetBalance = income - costs;
  economy.treasury += economy.budgetBalance;

  if (economy.treasury < 0) {
    economy.debt += Math.abs(economy.treasury) * 0.03;
    economy.treasury = 0;
  } else if (economy.budgetBalance < 0) {
    economy.debt += Math.abs(economy.budgetBalance) * 0.15;
  } else {
    economy.debt = Math.max(
      0,
      economy.debt - economy.budgetBalance * 0.04
    );
  }

  economy.publicServices = clamp(
    economy.publicServices +
    (budget.healthcare - 20) * 0.015 +
    (budget.education - 15) * 0.01,
    0,
    100
  );

  economy.infrastructure = clamp(
    economy.infrastructure + (budget.infrastructure - 15) * 0.012,
    0,
    100
  );

  economy.industry = clamp(
    economy.industry + (budget.industry - 10) * 0.01,
    0,
    100
  );

  economy.education = clamp(
    economy.education + (budget.education - 15) * 0.01,
    0,
    100
  );

  economy.healthcare = clamp(
    economy.healthcare + (budget.healthcare - 20) * 0.01,
    0,
    100
  );

  economy.trade = clamp(
    economy.trade +
    (game.diplomacy.sanctions.length ? -0.15 : 0.05),
    -100,
    100
  );
}

/* =========================
   POLITICS
========================= */

function simulatePolitics() {
  const politics = game.politics;
  const economy = game.economy;

  let change = 0;

  if (economy.growth > 2) change += 0.3;
  if (economy.growth < 0) change -= 0.5;
  if (economy.inflation > 5) change -= 0.35;
  if (economy.inflation > 10) change -= 0.5;
  if (economy.unemployment > 10) change -= 0.3;
  if (economy.unemployment < 5) change += 0.15;

  change += game.policies.reduce(
    (total, policy) => total + policy.approval * 0.08,
    0
  );

  politics.approval = clamp(
    politics.approval + change + rand(-0.25, 0.25),
    0,
    100
  );

  politics.stability = clamp(
    politics.stability +
    (politics.approval - 50) * 0.008 -
    politics.protests * 0.015 -
    politics.corruption * 0.002 +
    rand(-0.15, 0.15),
    0,
    100
  );

  politics.publicTrust = clamp(
    politics.publicTrust +
    (politics.approval - politics.publicTrust) * 0.03 -
    politics.corruption * 0.002,
    0,
    100
  );

  politics.protests = clamp(
    politics.protests +
    (politics.approval < 35 ? 1.5 : -0.8) +
    (economy.inflation > 10 ? 0.7 : 0) +
    rand(-0.4, 0.4),
    0,
    100
  );
}

/* =========================
   DIPLOMACY AND MILITARY
========================= */

function simulateDiplomacy() {
  for (const code in game.diplomacy.relations) {
    game.diplomacy.relations[code] = clamp(
      game.diplomacy.relations[code] + rand(-0.15, 0.15),
      -100,
      100
    );
  }

  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding -
    game.diplomacy.sanctions.length * 0.2 +
    rand(-0.15, 0.15),
    0,
    100
  );
}

function simulateMilitary() {
  const military = game.military;
  const defenceBudget = game.government.budget.defence;

  military.readiness = clamp(
    military.readiness +
    (defenceBudget - 15) * 0.025 +
    rand(-0.2, 0.2),
    0,
    100
  );

  military.morale = clamp(
    military.morale +
    (game.politics.approval - 50) * 0.003 +
    rand(-0.15, 0.15),
    0,
    100
  );

  military.defenceCapacity = clamp(
    military.defenceCapacity + (defenceBudget - 15) * 0.01,
    0,
    100
  );
}

/* =========================
   POLICY IMPLEMENTATION
========================= */

function updateActivePolicies() {
  for (const policy of game.policies) {
    policy.remaining--;
  }

  const completed = game.policies.filter(
    policy => policy.remaining <= 0
  );

  completed.forEach(policy => {
    activity(`${policy.name} has completed its implementation period.`);
  });

  game.policies = game.policies.filter(
    policy => policy.remaining > 0
  );
}

function selectPolicy(key) {
  const policy = POLICY_DATA[key];
  if (!policy) return;

  selectedPolicy = key;

  html("policyDetails", `
    <h3>${esc(policy.name)}</h3>

    <p>${esc(policy.description)}</p>

    <p>
      <strong>Estimated cost:</strong>
      ${policy.cost} treasury units
    </p>

    <p>
      <strong>Implementation period:</strong>
      ${policy.duration} months
    </p>

    <h4>Potential benefits</h4>

    <ul>
      ${policy.benefits.map(item => `<li>${esc(item)}</li>`).join("")}
    </ul>

    <h4>Risks and challenges</h4>

    <ul>
      ${policy.risks.map(item => `<li>${esc(item)}</li>`).join("")}
    </ul>

    <button
      id="implementPolicy"
      class="primary-btn"
      ${game.flags.opposition ? "disabled" : ""}
    >
      INTRODUCE THIS REFORM
    </button>
  `);
}

function implementPolicy() {
  if (!selectedPolicy || game.flags.opposition) return;

  const policy = POLICY_DATA[selectedPolicy];

  if (game.policies.some(item => item.key === selectedPolicy)) {
    notify("This reform has already been introduced.");
    return;
  }

  if (game.economy.treasury < policy.cost) {
    notify("Insufficient treasury funds.");
    return;
  }

  game.economy.treasury -= policy.cost;

  game.policies.push({
    key: selectedPolicy,
    name: policy.name,
    cost: policy.cost,
    duration: policy.duration,
    remaining: policy.duration,
    growth: policy.growth,
    approval: policy.approval,
    effects: structuredClone(policy.effects)
  });

  activity(`Parliamentary process began for ${policy.name}.`);

  notify(`${policy.name} introduced. Implementation has begun.`);

  selectedPolicy = null;

  renderAll();
}

/* =========================
   BUDGET
========================= */

function applyBudget() {
  if (game.flags.opposition) {
    notify("You are in opposition and cannot set the national budget.");
    return;
  }

  const keys = Object.keys(game.government.budget);
  const next = {};

  for (const key of keys) {
    next[key] = Number(
      $(`budget-${key}`)?.value ?? game.government.budget[key]
    );
  }

  const total = Object.values(next).reduce((a, b) => a + b, 0);

  if (total > 100) {
    notify(`Your allocations total ${total}%. Maximum is 100%.`);
    return;
  }

  game.government.budget = next;

  activity("The government approved a revised national budget.");

  renderAll();
  notify("Budget updated.");
}

/* =========================
   DIPLOMACY
========================= */

function diplomaticAction(action) {
  if (game.flags.opposition) {
    notify("You cannot conduct official diplomacy while in opposition.");
    return;
  }

  const target = $("diplomacyCountry")?.value;

  if (!target || target === game.countryCode) return;

  const relations = game.diplomacy.relations;
  const current = Number(relations[target] ?? 0);

  if (action === "improve") {
    relations[target] = clamp(current + 8, -100, 100);
  }

  if (action === "trade") {
    relations[target] = clamp(current + 4, -100, 100);
    game.economy.trade += 2;
    game.diplomacy.tradeAgreements.push(target);
  }

  if (action === "condemn") {
    relations[target] = clamp(current - 7, -100, 100);
  }

  if (action === "sanction") {
    if (game.diplomacy.sanctions.includes(target)) {
      notify("Already sanctioned.");
      return;
    }

    relations[target] = clamp(current - 15, -100, 100);
    game.diplomacy.sanctions.push(target);
  }

  activity(
    `Diplomatic action "${action}" taken regarding ${COUNTRIES[target].name}.`
  );

  renderAll();
}

/* =========================
   ELECTIONS
========================= */

function elections() {
  const politics = game.politics;

  const elapsed = game.monthNumber - politics.lastElection;

  if (
    politics.midterm &&
    game.countryCode === "USA" &&
    elapsed === 24
  ) {
    const result = clamp(
      politics.approval + rand(-12, 12),
      0,
      100
    );

    politics.parliament = clamp(
      politics.parliament + (result < 45 ? -12 : 5),
      0,
      100
    );

    activity(
      `United States midterm election: governing party support ${fmt(result)}%.`
    );

    game.events.unshift({
      title: "Midterm election results",
      description: `The governing party received an estimated ${fmt(result)}% support in this simulation's midterm assessment.`,
      date: dateString(),
      resolved: true
    });
  }

  if (elapsed >= politics.electionCycle) {
    const result = clamp(
      politics.approval +
      (politics.stability - 50) * 0.15 +
      rand(-10, 10),
      0,
      100
    );

    const won = result >= 45;

    politics.electionResults.push({
      year: game.year,
      result,
      won
    });

    politics.lastElection = game.monthNumber;
    politics.governmentStatus = won ? "Re-elected" : "Defeated";

    politics.parliament = clamp(
      won ? 45 + result * 0.45 : 35 + result * 0.3,
      5,
      95
    );

    game.flags.opposition = !won;
    game.role = won ? "Head of Government" : "Opposition Leader";

    activity(
      won
        ? "Your government won the general election."
        : "Your government lost the general election."
    );

    game.events.unshift({
      title: "General election results",
      description: won
        ? "Your party retained office."
        : "Your party lost office and moved into opposition.",
      date: dateString(),
      resolved: true
    });
  }
}

/* =========================
   MONTHLY EVENTS
========================= */

function generateMonthlyEvents() {
  const count = 2 + Math.floor(Math.random() * 3);

  const available = [...EVENT_TEMPLATES];

  for (let i = 0; i < count; i++) {
    const template = pick(
      available.length ? available : EVENT_TEMPLATES
    );

    const event = structuredClone(template);

    if (available.length) {
      const index = available.indexOf(template);
      available.splice(index, 1);
    }

    event.date = dateString();
    event.resolved = false;
    event.id = crypto.randomUUID();

    game.events.unshift(event);
  }

  game.events = game.events.slice(0, 60);

  activity(`${count} new national and international developments were reported.`);
}

/* =========================
   EVENT DECISIONS — FIXED
========================= */

function resolveEvent(index) {
  if (!pendingEvent) return;

  const selectedEvent = pendingEvent;

  if (selectedEvent.resolved) {
    pendingEvent = null;
    notify("This event has already been resolved.");
    return;
  }

  const choice = selectedEvent.choices?.[index];

  if (!choice) {
    notify("Invalid event response.");
    return;
  }

  const effects = choice.effects || {};

  game.politics.approval = clamp(
    game.politics.approval + (effects.approval || 0),
    0,
    100
  );

  game.politics.stability = clamp(
    game.politics.stability + (effects.stability || 0),
    0,
    100
  );

  game.politics.parliament = clamp(
    game.politics.parliament + (effects.parliament || 0),
    0,
    100
  );

  game.economy.treasury += effects.treasury || 0;

  game.economy.inflation = clamp(
    game.economy.inflation + (effects.inflation || 0),
    -1,
    40
  );

  game.economy.growth = clamp(
    game.economy.growth + (effects.growth || 0),
    -8,
    10
  );

  game.economy.trade = clamp(
    game.economy.trade + (effects.trade || 0),
    -100,
    100
  );

  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding + (effects.standing || 0),
    0,
    100
  );

  selectedEvent.resolved = true;
  selectedEvent.choice = choice.label;
  selectedEvent.resolvedDate = dateString();

  activity(
    `Decision: ${choice.label}. ${choice.description}`
  );

  pendingEvent = null;

  renderAll();

  localStorage.setItem(SAVE_KEY, JSON.stringify(game));

  notify(`Decision recorded: ${choice.label}`);
}

/* =========================
   MINISTERS
========================= */

function dismissMinister(index) {
  if (game.flags.opposition) return;

  const minister = game.government.ministers[index];
  if (!minister) return;

  game.government.ministers.splice(index, 1);

  activity(
    `${minister.name} was dismissed as Minister of ${minister.role}.`
  );

  renderGovernment();
}

function appointMinister() {
  if (
    game.flags.opposition ||
    game.government.ministers.length >= 8
  ) return;

  const name = prompt("Minister's name?");
  if (!name?.trim()) return;

  const occupiedRoles = game.government.ministers.map(m => m.role);

  const role =
    MINISTER_ROLES.find(r => !occupiedRoles.includes(r)) ||
    "Minister without portfolio";

  game.government.ministers.push({
    name: name.trim(),
    role,
    competence: Math.round(rand(45, 85)),
    loyalty: Math.round(rand(45, 90))
  });

  activity(`${name.trim()} was appointed as Minister of ${role}.`);

  renderGovernment();
}

/* =========================
   OVERVIEW
========================= */

function renderOverview() {
  const economy = game.economy;
  const politics = game.politics;

  html("nationalSituation", `
    <p>Economic growth: ${fmt(economy.growth)}%</p>
    <p>Political stability: ${fmt(politics.stability)}/100</p>
    <p>Public trust: ${fmt(politics.publicTrust)}/100</p>
    <p>Protests: ${fmt(politics.protests)}/100</p>
  `);

  html("governmentSummary", `
    <p>Leader: ${esc(game.leader)}</p>
    <p>Party: ${esc(game.party)}</p>
    <p>Position: ${esc(game.role)}</p>
    <p>Parliament: ${fmt(politics.parliament)}%</p>
  `);

  html("politicalSituation", `
    <p>Approval: ${fmt(politics.approval)}%</p>
    <p>Stability: ${fmt(politics.stability)}</p>
    <p>Corruption: ${fmt(politics.corruption)}</p>
    <p>Opposition strength: ${fmt(politics.oppositionStrength)}</p>
  `);

  html("electionCalendar", `
    <p>
      Next general election in approximately
      ${Math.max(0, politics.electionCycle - (game.monthNumber - politics.lastElection))}
      months.
    </p>
    <p>Status: ${esc(politics.governmentStatus)}</p>
  `);

  html(
    "latestDevelopments",
    game.activity.slice(0, 6).map(item => `
      <div class="activity-item">
        <small>${esc(item.date)}</small>
        <p>${esc(item.message)}</p>
      </div>
    `).join("")
  );
}

/* =========================
   GOVERNMENT
========================= */

function renderGovernment() {
  html(
    "ministerList",

    game.government.ministers.map((minister, index) => `
      <div class="minister">
        <strong>${esc(minister.role)}</strong>
        <p>${esc(minister.name)}</p>
        <p>Competence: ${minister.competence} · Loyalty: ${minister.loyalty}</p>

        ${
          game.flags.opposition
            ? ""
            : `<button class="danger-btn" data-dismiss="${index}">Dismiss</button>`
        }
      </div>
    `).join("") +

    (
      !game.flags.opposition &&
      game.government.ministers.length < 8
        ? `<button id="appointMinister" class="secondary-btn">APPOINT MINISTER</button>`
        : ""
    )
  );

  html("parliamentInfo", `
    <p>Parliamentary support: ${fmt(game.politics.parliament)}%</p>
    <p>Government status: ${esc(game.politics.governmentStatus)}</p>
  `);

  html(
    "policyList",
    Object.entries(POLICY_DATA).map(([key, policy]) => `
      <div class="policy-card">
        <h4>${esc(policy.name)}</h4>
        <p>${esc(policy.description)}</p>
        <button class="secondary-btn" data-policy="${key}">
          VIEW REFORM
        </button>
      </div>
    `).join("")
  );

  if (game.flags.opposition) {
    text("governmentWarning", "You are currently in opposition.");
  } else {
    text("governmentWarning", "");
  }
}

/* =========================
   ECONOMY
========================= */

function renderEconomy() {
  const economy = game.economy;

  html("economicOutlook", `
    <p>GDP index: ${fmt(economy.gdp, 2)}</p>
    <p>Growth: ${fmt(economy.growth)}%</p>
    <p>Inflation: ${fmt(economy.inflation)}%</p>
    <p>Unemployment: ${fmt(economy.unemployment)}%</p>
    <p>Debt: ${fmt(economy.debt)}%</p>
    <p>Treasury: ${fmt(economy.treasury)}</p>
  `);

  const sectors = [
    ["Infrastructure", economy.infrastructure],
    ["Industry", economy.industry],
    ["Education", economy.education],
    ["Healthcare", economy.healthcare],
    ["Public services", economy.publicServices]
  ];

  html(
    "sectorList",
    sectors.map(([name, value]) => `
      <p>${name}: ${fmt(value)}/100</p>
      <div class="progress-track">
        <div class="progress-fill" style="width:${clamp(value, 0, 100)}%"></div>
      </div>
    `).join("")
  );

  html(
    "budgetControls",
    Object.entries(game.government.budget).map(([key, value]) => `
      <label class="budget-control">
        <span>${esc(key)}</span>
        <strong id="budget-value-${key}">${value}%</strong>

        <input
          type="range"
          min="0"
          max="50"
          step="1"
          id="budget-${key}"
          value="${value}"
          ${game.flags.opposition ? "disabled" : ""}
        >
      </label>
    `).join("")
  );

  Object.keys(game.government.budget).forEach(key => {
    $(`budget-${key}`)?.addEventListener("input", event => {
      text(`budget-value-${key}`, event.target.value + "%");
    });
  });
}

/* =========================
   DIPLOMACY DISPLAY
========================= */

function renderDiplomacy() {
  const select = $("diplomacyCountry");

  if (select) {
    const oldValue = select.value;

    select.innerHTML = Object.entries(COUNTRIES)
      .filter(([code]) => code !== game.countryCode)
      .map(([code, country]) => `
        <option value="${code}">
          ${esc(country.flag)} ${esc(country.name)}
        </option>
      `).join("");

    if (oldValue && oldValue !== game.countryCode) {
      select.value = oldValue;
    }
  }

  html(
    "diplomacyList",
    Object.entries(game.diplomacy.relations).map(([code, value]) => `
      <div class="diplomacy-item">
        <strong>${esc(COUNTRIES[code]?.name || code)}</strong>
        <p>Relationship: ${fmt(value)}/100</p>
      </div>
    `).join("")
  );

  text(
    "internationalStanding",
    fmt(game.diplomacy.internationalStanding) + "/100"
  );

  html(
    "sanctionsList",
    game.diplomacy.sanctions.map(code => `
      <p>${esc(COUNTRIES[code]?.name || code)}</p>
    `).join("") || "<p>No active sanctions.</p>"
  );
}

/* =========================
   EVENTS DISPLAY
========================= */

function renderEvents() {
  const feed = $("eventFeed");
  if (!feed) return;

  feed.innerHTML = game.events.map(event => {
    const isPending = !event.resolved;

    return `
      <article class="panel event-item">

        <small>
          ${esc(event.category || "DEVELOPMENT")}
          · ${esc(event.date)}
        </small>

        <h3>${esc(event.title)}</h3>

        <p>${esc(event.description)}</p>

        ${
          isPending
            ? `
              <div class="event-choices">

                ${event.choices.map((choice, index) => `
                  <div class="policy-card">

                    <h4>${esc(choice.label)}</h4>

                    <p>${esc(choice.description)}</p>

                    <button
                      class="secondary-btn"
                      data-event-id="${esc(event.id)}"
                      data-event-choice="${index}"
                    >
                      CHOOSE THIS RESPONSE
                    </button>

                  </div>
                `).join("")}

              </div>
            `
            : `
              <p class="muted">
                Resolved
                ${event.choice ? ` · Decision: ${esc(event.choice)}` : ""}
              </p>
            `
        }

      </article>
    `;
  }).join("") || "<p>No events recorded.</p>";
}

/* =========================
   AI ADVISER — LOCAL AI + FALLBACK
========================= */

function sendMessage(sender, message) {
  const container = $("chatMessages");
  if (!container) return;

  const element = document.createElement("div");
  element.className = `chat-message ${sender}`;

  const heading = document.createElement("strong");
  heading.textContent = sender === "user" ? "You" : "WORLDSTATE Adviser";

  const paragraph = document.createElement("p");
  paragraph.textContent = message;

  element.append(heading, paragraph);
  container.append(element);
  container.scrollTop = container.scrollHeight;
}

function getAdviserContext() {
  return {
    country: game.countryName,
    countryCode: game.countryCode,
    date: dateString(),
    leader: game.leader,
    role: game.role,
    party: game.party,
    economy: game.economy,
    politics: game.politics,
    government: {
      budget: game.government.budget,
      ministers: game.government.ministers
    },
    diplomacy: game.diplomacy,
    policies: game.policies,
    recentEvents: game.events.slice(0, 6).map(event => ({
      title: event.title,
      description: event.description,
      category: event.category,
      resolved: event.resolved,
      choice: event.choice
    })),
    territories: game.territories
  };
}

async function sendChat() {
  const input = $("chatInput");
  const sendButton = $("sendChat");

  if (!input || !game || aiBusy) return;

  const message = input.value.trim();
  if (!message) return;

  aiBusy = true;
  if (sendButton) sendButton.disabled = true;

  input.value = "";
  sendMessage("user", message);

  try {
    let reply = null;

    if (aiAdviser) {
      try {
        reply = await aiAdviser.ask(message, getAdviserContext());
      } catch (error) {
        console.warn("WORLDSTATE local AI error:", error);
      }
    }

    if (!reply) {
      reply = localAdvice(message);
      text("aiStatus", "Built-in adviser active — local AI unavailable");
    }

    sendMessage("assistant", reply);
  } catch (error) {
    console.error("WORLDSTATE adviser error:", error);
    sendMessage("assistant", "I couldn't process that question. Please try again.");
    text("aiStatus", "Adviser error");
  } finally {
    aiBusy = false;
    if (sendButton) sendButton.disabled = false;
  }
}

function localAdvice(message) {
  const query = message.toLowerCase();
  const economy = game.economy;
  const politics = game.politics;
  const budget = game.government.budget;

  if (query.includes("education") || query.includes("school")) {
    const policy = POLICY_DATA.education;
    let advice = `Education is currently ${fmt(economy.education)}/100. Your education budget allocation is ${fmt(budget.education)}%. `;

    if (policy) {
      advice += `${policy.name} costs ${fmt(policy.cost)} treasury units and takes ${fmt(policy.duration, 0)} months in this simulation. `;
    }

    return advice + "Education investment can strengthen long-term skills and productivity, but the benefits take time and compete with other spending priorities.";
  }

  if (query.includes("inflation") || query.includes("prices")) {
    let advice = `Inflation is currently ${fmt(economy.inflation)}%. `;

    if (economy.inflation > 8) {
      advice += "Inflation is high in this simulation. Consider supply-side improvements, targeted support for vulnerable households and carefully managed public spending. Avoid assuming that a single policy will solve it.";
    } else if (economy.inflation > 4) {
      advice += "Inflation is elevated. Monitor supply constraints, public spending and the effects of investment. Consider targeted rather than broad-based support.";
    } else {
      advice += "Inflation is relatively contained. Monitor price pressures while avoiding policies that create unnecessary demand.";
    }

    return advice;
  }

  if (query.includes("unemployment") || query.includes("jobs") || query.includes("employment")) {
    return `Unemployment is ${fmt(economy.unemployment)}%, while economic growth is ${fmt(economy.growth)}%. Your budget allocates ${fmt(budget.industry)}% to industry and ${fmt(budget.infrastructure)}% to infrastructure. Productive investment and business activity may support employment, although results take time.`;
  }

  if (query.includes("debt") || query.includes("budget") || query.includes("spending") || query.includes("treasury")) {
    return `Your debt is ${fmt(economy.debt)}% of GDP. Treasury: ${fmt(economy.treasury)}. Current budget balance: ${fmt(economy.budgetBalance)}. Review spending priorities, revenue and the quality of public investment. Persistent deficits can increase debt, while abrupt cuts may weaken services and growth.`;
  }

  if (query.includes("election") || query.includes("approval") || query.includes("protest") || query.includes("public support")) {
    return `Government approval is ${fmt(politics.approval)}%, parliamentary support is ${fmt(politics.parliament)}%, public trust is ${fmt(politics.publicTrust)}/100 and protests are at ${fmt(politics.protests)}/100. Economic performance, public services and trust in government all influence your political position.`;
  }

  if (query.includes("diplomacy") || query.includes("sanction") || query.includes("foreign") || query.includes("relationship")) {
    return `Your international standing is ${fmt(game.diplomacy.internationalStanding)}/100. You have ${game.diplomacy.sanctions.length} active sanctions. Review the diplomatic and economic consequences of each action, including possible effects on trade and relationships.`;
  }

  if (query.includes("healthcare") || query.includes("hospital") || query.includes("health")) {
    return `Healthcare currently scores ${fmt(economy.healthcare)}/100, and healthcare receives ${fmt(budget.healthcare)}% of your budget. Improving access and quality may strengthen public welfare, but consider funding, staffing and implementation capacity.`;
  }

  if (query.includes("industry") || query.includes("industrial")) {
    return `Industry currently scores ${fmt(economy.industry)}/100, and receives ${fmt(budget.industry)}% of your budget. Consider workforce skills, infrastructure, access to finance, trade links and the stability of the business environment when planning industrial development.`;
  }

  return `Your current situation in ${game.countryName}: growth ${fmt(economy.growth)}%, inflation ${fmt(economy.inflation)}%, unemployment ${fmt(economy.unemployment)}%, debt ${fmt(economy.debt)}% of GDP, approval ${fmt(politics.approval)}% and stability ${fmt(politics.stability)}/100. Ask about a specific area such as inflation, employment, debt, education, healthcare, elections or diplomacy for a more focused assessment. This is the built-in rules-based adviser.`;
}

/* =========================
   MAIN RENDER
========================= */

function renderAll() {
  if (!game) return;

  text("worldDate", dateString());
  text("dateHeading", dateString());

  text(
    "countryHeading",
    `${COUNTRIES[game.countryCode].flag} ${game.countryName}`
  );

  text(
    "leaderHeading",
    `${game.leader} — ${game.role}`
  );

  text("metricGDP", fmt(game.economy.gdp, 2));
  text("metricInflation", fmt(game.economy.inflation) + "%");
  text("metricUnemployment", fmt(game.economy.unemployment) + "%");
  text("metricApproval", fmt(game.politics.approval) + "%");
  text("metricDebt", fmt(game.economy.debt) + "%");
  text("metricBalance", fmt(game.economy.budgetBalance, 2));
  text("metricTreasury", fmt(game.economy.treasury));
  text("metricTrade", fmt(game.economy.trade));

  renderOverview();
  renderGovernment();
  renderEconomy();
  renderDiplomacy();
  renderEvents();

  html(
    "activityLog",
    game.activity.slice(0, 25).map(item => `
      <div class="activity-item">
        <small>${esc(item.date)}</small>
        <p>${esc(item.message)}</p>
      </div>
    `).join("")
  );

  if (mapStarted) {
    updateMapGameState(game);
  }
}

/* =========================
   START APPLICATION
========================= */

document.addEventListener("DOMContentLoaded", initialise);

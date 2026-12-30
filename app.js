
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

const SAVE_KEY = "worldstate_save_v3";

let game = null;
let pendingEvent = null;
let selectedPolicy = null;
let mapStarted = false;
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
  game.activity.unshift({ message, date: dateString() });
  game.activity = game.activity.slice(0, 100);
}

function notify(message) {
  const element = $("notification");
  if (!element) return;

  element.textContent = message;
  element.classList.remove("hidden");

  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => element.classList.add("hidden"), 3500);
}

function text(id, value) {
  if ($(id)) $(id).textContent = value;
}

function html(id, value) {
  if ($(id)) $(id).innerHTML = value;
}

function activeWar() {
  return game?.wars?.find(w => w.status === "active") || null;
}

function pendingWarResolution() {
  return game?.wars?.find(w => w.status === "awaiting_decision") || null;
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
      defenceCapacity: 50,
      conscription: 0,
      manpower: 100
    },

    territories: {
      controlled: [],
      disputed: [],
      lost: [],
      annexed: []
    },

    wars: [],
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
   SAVE COMPATIBILITY
========================= */

function upgradeSave(saved) {
  saved.wars ||= [];
  saved.military ||= {};
  saved.military.readiness ??= 55;
  saved.military.morale ??= 65;
  saved.military.defenceCapacity ??= 50;
  saved.military.conscription ??= 0;
  saved.military.manpower ??= 100;

  saved.territories ||= { controlled: [], disputed: [], lost: [] };
  saved.territories.controlled ||= [];
  saved.territories.disputed ||= [];
  saved.territories.lost ||= [];
  saved.territories.annexed ||= [];

  saved.wars.forEach(war => {
    if (war.status === "awaiting_decision") {
      war.pendingDecision = true;
    }
  });

  saved.diplomacy ||= {};
  saved.diplomacy.relations ||= {};
  saved.diplomacy.sanctions ||= [];
  saved.diplomacy.tradeAgreements ||= [];
  saved.diplomacy.internationalStanding ??= 50;

  return saved;
}

/* =========================
   INITIALISATION
========================= */

function initialise() {
  aiAdviser = createLocalAdviser({
    onStatus: message => text("aiStatus", message)
  });

  text("aiStatus", "Local adviser available");

  const countrySelect = $("countrySelect");
  if (!countrySelect) return;

  countrySelect.innerHTML = Object.entries(COUNTRIES)
    .map(([code, country]) => `
      <option value="${code}">
        ${esc(country.flag)} ${esc(country.name)}
      </option>
    `).join("");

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

  $("applyWarBudget")?.addEventListener("click", applyWarBudget);
  $("warDefenceSlider")?.addEventListener("input", updateWarBudgetPreview);
  $("applyConscription")?.addEventListener("click", applyConscription);
  $("conscriptionLevel")?.addEventListener("change", renderConscriptionInfo);
  $("appointDefenceMinister")?.addEventListener("click", appointDefenceMinister);
  $("declareWar")?.addEventListener("click", declareWar);

  document.addEventListener("click", handleActions);

  previewCountry();
}

function previewCountry() {
  const country = COUNTRIES[$("countrySelect")?.value];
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
    game = upgradeSave(JSON.parse(raw));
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
  mapStarted = false;

  $("gameScreen")?.classList.add("hidden");
  $("setupScreen")?.classList.remove("hidden");
}

/* =========================
   NAVIGATION
========================= */

function switchTab(tab) {
  if (!game) return;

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
        text("mapCountryName", name);
        text(
          "mapCountryInfo",
          code === game.countryCode
            ? "This is your country."
            : (game.territories.annexed || []).includes(code)
              ? `This territory is now part of ${game.countryName}.`
              : "Foreign country selected. Review its diplomatic relationship or the War tab."
        );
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
  if (!game) return;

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

  const eventChoice = event.target.closest("[data-event-choice]");
  if (eventChoice) {
    const selected = game.events.find(item =>
      item.id === eventChoice.dataset.eventId && !item.resolved
    );

    if (!selected) {
      notify("This event has already been resolved.");
      return;
    }

    resolveEvent(selected, Number(eventChoice.dataset.eventChoice));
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

  const warAction = event.target.closest("[data-war-action]");
  if (warAction) {
    handleWarAction(warAction.dataset.warAction);
    return;
  }

  const goto = event.target.closest("[data-goto]");
  if (goto) switchTab(goto.dataset.goto);
}

/* =========================
   MONTHLY SIMULATION
========================= */

function nextMonth() {
  if (!game || game.flags.gameOver) return;

  if (pendingEvent) {
    notify("Resolve the current event first.");
    switchTab("events");
    return;
  }

  if (pendingWarResolution()) {
    notify("Choose what to do after your military victory first.");
    switchTab("war");
    return;
  }

  game.monthNumber++;
  game.month++;

  if (game.month > 12) {
    game.month = 1;
    game.year++;
  }

  simulateWars();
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
  const e = game.economy;
  const b = game.government.budget;
  const war = activeWar();

  const investment =
    b.infrastructure * 0.009 +
    b.education * 0.006 +
    b.industry * 0.012;

  const warPenalty = war ? 0.35 + war.months * 0.015 : 0;

  e.growth = clamp(
    1.2 + investment -
    e.inflation * 0.12 -
    game.diplomacy.sanctions.length * 0.3 -
    warPenalty +
    rand(-0.3, 0.3),
    -8,
    10
  );

  e.gdp *= 1 + e.growth / 1200;

  e.inflation = clamp(
    e.inflation +
    b.welfare * 0.008 +
    b.infrastructure * 0.004 -
    b.reserve * 0.025 +
    (war ? 0.18 : 0) +
    rand(-0.12, 0.12),
    -1,
    40
  );

  e.unemployment = clamp(
    e.unemployment -
    (b.industry * 0.012 + b.infrastructure * 0.006 + e.growth * 0.05) * 0.08 +
    (game.military.conscription === 2 ? 0.08 : 0) +
    rand(-0.08, 0.08),
    1,
    35
  );

  const income = e.gdp * 0.015 + e.trade * 0.002;
  const spending = Object.values(b).reduce((a, value) => a + value, 0);
  const costs = e.gdp * (spending / 100) * 0.012;

  e.budgetBalance = income - costs - (war ? e.gdp * 0.004 : 0);
  e.treasury += e.budgetBalance;

  if (war) {
    e.treasury -= Math.max(0.2, e.gdp * 0.003);
  }

  if (e.treasury < 0) {
    e.debt += Math.abs(e.treasury) * 0.03;
    e.treasury = 0;
  } else if (e.budgetBalance < 0) {
    e.debt += Math.abs(e.budgetBalance) * 0.15;
  } else {
    e.debt = Math.max(0, e.debt - e.budgetBalance * 0.04);
  }

  e.publicServices = clamp(
    e.publicServices +
    (b.healthcare - 20) * 0.015 +
    (b.education - 15) * 0.01,
    0, 100
  );

  e.infrastructure = clamp(e.infrastructure + (b.infrastructure - 15) * 0.012, 0, 100);
  e.industry = clamp(e.industry + (b.industry - 10) * 0.01, 0, 100);
  e.education = clamp(e.education + (b.education - 15) * 0.01, 0, 100);
  e.healthcare = clamp(e.healthcare + (b.healthcare - 20) * 0.01, 0, 100);

  if (war && b.healthcare < 15) {
    e.healthcare = clamp(e.healthcare - 0.15, 0, 100);
  }

  e.trade = clamp(
    e.trade + (game.diplomacy.sanctions.length ? -0.15 : 0.05),
    -100, 100
  );

  // Annexed territory creates continuing administrative expenditure.
  const annexedCount = game.territories.annexed.length;
  if (annexedCount > 0) {
    e.treasury -= annexedCount * Math.max(0.1, e.gdp * 0.0008);
    e.growth = clamp(e.growth - annexedCount * 0.04, -8, 10);
  }
}

/* =========================
   POLITICS
========================= */

function simulatePolitics() {
  const p = game.politics;
  const e = game.economy;
  const war = activeWar();

  let change = 0;

  if (e.growth > 2) change += 0.3;
  if (e.growth < 0) change -= 0.5;
  if (e.inflation > 5) change -= 0.35;
  if (e.inflation > 10) change -= 0.5;
  if (e.unemployment > 10) change -= 0.3;
  if (e.unemployment < 5) change += 0.15;

  if (war) {
    change -= 0.35;
    if (war.score > 35) change += 0.15;
    if (war.score < -35) change -= 0.35;
    if (game.military.conscription === 1) change -= 0.15;
    if (game.military.conscription === 2) change -= 0.4;
  }

  const annexedCount = game.territories.annexed.length;
  if (annexedCount > 0) change -= annexedCount * 0.08;

  change += game.policies.reduce((total, policy) => total + policy.approval * 0.08, 0);

  p.approval = clamp(p.approval + change + rand(-0.25, 0.25), 0, 100);

  p.stability = clamp(
    p.stability +
    (p.approval - 50) * 0.008 -
    p.protests * 0.015 -
    p.corruption * 0.002 +
    (war ? -0.15 : 0) -
    annexedCount * 0.06 +
    rand(-0.15, 0.15),
    0, 100
  );

  p.publicTrust = clamp(
    p.publicTrust + (p.approval - p.publicTrust) * 0.03 - p.corruption * 0.002,
    0, 100
  );

  p.protests = clamp(
    p.protests +
    (p.approval < 35 ? 1.5 : -0.8) +
    (e.inflation > 10 ? 0.7 : 0) +
    (war && game.military.conscription === 2 ? 0.8 : 0) +
    annexedCount * 0.08 +
    rand(-0.4, 0.4),
    0, 100
  );
}

/* =========================
   DIPLOMACY AND MILITARY
========================= */

function simulateDiplomacy() {
  for (const code in game.diplomacy.relations) {
    game.diplomacy.relations[code] = clamp(
      game.diplomacy.relations[code] + rand(-0.15, 0.15),
      -100, 100
    );
  }

  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding -
    game.diplomacy.sanctions.length * 0.2 +
    (activeWar() ? -0.35 : 0) +
    rand(-0.15, 0.15),
    0, 100
  );
}

function simulateMilitary() {
  const m = game.military;
  const budget = game.government.budget.defence;
  const war = activeWar();

  m.readiness = clamp(
    m.readiness + (budget - 15) * 0.025 + rand(-0.2, 0.2),
    0, 100
  );

  m.morale = clamp(
    m.morale +
    (game.politics.approval - 50) * 0.003 +
    (war && war.score < -30 ? -0.4 : 0) +
    rand(-0.15, 0.15),
    0, 100
  );

  m.defenceCapacity = clamp(
    m.defenceCapacity + (budget - 15) * 0.01,
    0, 100
  );

  m.manpower = clamp(
    100 + m.conscription * 15,
    0, 100
  );
}

/* =========================
   WAR SYSTEM
========================= */

function countryStrength(code) {
  const country = COUNTRIES[code];
  if (!country) return 50;

  return clamp(
    35 +
    Math.sqrt(Math.max(0, country.gdp)) * 5 +
    country.stability * 0.25,
    20,
    95
  );
}

function defenceMinister() {
  return game.government.ministers.find(m => m.role === "Defence") || null;
}

function playerWarCapacity() {
  const minister = defenceMinister();
  const competence = minister?.competence || 45;
  const m = game.military;
  const budget = game.government.budget.defence;

  return clamp(
    m.readiness * 0.30 +
    m.defenceCapacity * 0.25 +
    m.morale * 0.20 +
    budget * 0.65 +
    competence * 0.15 +
    m.conscription * 3,
    10,
    100
  );
}

function declareWar() {
  if (game.flags.opposition) {
    notify("Your government is in opposition and cannot declare war.");
    return;
  }

  if (activeWar() || pendingWarResolution()) {
    notify("Resolve your current conflict before starting another.");
    return;
  }

  const target = $("warTarget")?.value;
  const objective = $("warObjective")?.value;

  if (!target || target === game.countryCode || !COUNTRIES[target]) {
    notify("Choose a valid country.");
    return;
  }

  if ((game.territories.annexed || []).includes(target)) {
    notify("This country is already part of your territory.");
    return;
  }

  const confirmed = confirm(
    `Declare war on ${COUNTRIES[target].name}?\n\nThis will damage your economy, diplomatic standing and political stability. The conflict may last many months or years.`
  );

  if (!confirmed) return;

  const war = {
    id: crypto.randomUUID(),
    target,
    targetName: COUNTRIES[target].name,
    objective: objective || "General political objective",
    started: dateString(),
    months: 0,
    score: 0,
    exhaustion: 0,
    status: "active",
    outcome: null,
    resolution: null,
    pendingDecision: false,
    humanitarianPressure: 0
  };

  game.wars.unshift(war);

  game.diplomacy.relations[target] = -100;
  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding - 12, 0, 100
  );

  game.economy.treasury -= Math.max(1, game.economy.gdp * 0.01);
  game.politics.approval = clamp(game.politics.approval - 4, 0, 100);
  game.politics.stability = clamp(game.politics.stability - 2, 0, 100);

  activity(`Your government declared war on ${war.targetName}. Political objective: ${war.objective}.`);
  notify(`War declared against ${war.targetName}.`);

  renderAll();
  switchTab("war");
}

function simulateWars() {
  const war = activeWar();
  if (!war) return;

  war.months++;

  const playerCapacity = playerWarCapacity();
  const opponentCapacity = countryStrength(war.target);

  const minister = defenceMinister();
  const leadershipEffect = ((minister?.competence || 45) - 50) * 0.025;

  const difference =
    (playerCapacity - opponentCapacity) * 0.035 +
    leadershipEffect +
    rand(-2.2, 2.2);

  war.score = clamp(war.score + difference, -100, 100);

  war.exhaustion = clamp(
    war.exhaustion +
    0.8 +
    game.government.budget.defence * 0.015 +
    game.military.conscription * 0.35,
    0, 100
  );

  war.humanitarianPressure = clamp(
    war.humanitarianPressure + 0.8 + Math.max(0, war.months - 6) * 0.04,
    0, 100
  );

  if (war.months % 3 === 0) {
    activity(
      `War report: month ${war.months} against ${war.targetName}. Strategic position: ${fmt(war.score)}.`
    );
  }

  if (war.months === 3) {
    activity(`International concern is increasing over the conflict with ${war.targetName}.`);
  }

  if (war.months >= 6 && war.score >= 65) {
    finishWar(war, "favourable");
    return;
  }

  if (war.months >= 6 && war.score <= -65) {
    finishWar(war, "unfavourable");
    return;
  }

  if (war.months >= 36) {
    finishWar(war, "stalemate");
    return;
  }

  if (war.exhaustion >= 85) {
    finishWar(war, "exhaustion");
  }
}

/*
 * A favourable military result does not automatically annex territory.
 * It pauses here and lets the player choose how the conflict ends.
 */
function finishWar(war, outcome) {
  if (!war || war.status !== "active") return;

  war.outcome = outcome;
  war.ended = dateString();

  if (outcome === "favourable") {
    war.status = "awaiting_decision";
    war.pendingDecision = true;

    game.politics.approval = clamp(game.politics.approval + 3, 0, 100);
    activity(`Your forces achieved a favourable result against ${war.targetName}. Your government must now choose whether to withdraw after the limited objective or pursue annexation.`);
    notify("Victory achieved. Choose your political outcome.");
    renderAll();
    switchTab("war");
    return;
  }

  war.status = "ended";
  war.pendingDecision = false;

  if (outcome === "unfavourable") {
    game.politics.approval = clamp(game.politics.approval - 5, 0, 100);
    game.diplomacy.internationalStanding = clamp(
      game.diplomacy.internationalStanding - 3, 0, 100
    );
    activity(`The conflict with ${war.targetName} ended with an unfavourable settlement.`);
  } else {
    game.politics.approval = clamp(game.politics.approval - 2, 0, 100);
    activity(`The conflict with ${war.targetName} ended without a decisive settlement.`);
  }

  game.military.morale = clamp(game.military.morale - 5, 0, 100);
  game.military.readiness = clamp(game.military.readiness - 8, 0, 100);

  markTerritorialChange(war.target, `Conflict ended: ${war.targetName} is marked as conflict-affected.`);

  notify(`War ended: ${outcome}.`);
}

/* =========================
   POST-VICTORY DECISIONS
========================= */

function resolveLimitedOperation(war) {
  if (!war || war.status !== "awaiting_decision") return;

  war.status = "ended";
  war.pendingDecision = false;
  war.resolution = "limited_operation";
  war.ended = dateString();

  // Withdrawal ends the conflict without changing territorial ownership.
  game.diplomacy.relations[war.target] = clamp(
    (game.diplomacy.relations[war.target] ?? -100) + 45,
    -100,
    100
  );

  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding + 3 - war.humanitarianPressure * 0.025,
    0,
    100
  );

  game.military.morale = clamp(game.military.morale + 2, 0, 100);
  game.military.readiness = clamp(game.military.readiness - 5, 0, 100);

  game.politics.approval = clamp(game.politics.approval + 1, 0, 100);

  activity(
    `Limited operation concluded against ${war.targetName}. The government declared its political objective achieved and withdrew. No territory was annexed.`
  );

  markTerritorialChange(
    war.target,
    `Limited operation concluded in ${war.targetName}. The country remains independent.`
  );

  notify("Limited operation concluded. Your forces have withdrawn.");
  renderAll();
}

function resolveConquest(war) {
  if (!war || war.status !== "awaiting_decision") return;

  const targetCode = war.target;
  const targetCountry = COUNTRIES[targetCode];

  if (!targetCountry) {
    notify("The target country could not be found.");
    return;
  }

  if ((game.territories.annexed || []).includes(targetCode)) {
    notify("This country has already been annexed.");
    return;
  }

  const confirmed = confirm(
    `Annex ${war.targetName}?\n\nThis will make its territory part of ${game.countryName}. It will cause major diplomatic backlash, domestic instability, administrative costs and possible resistance. This decision cannot be reversed automatically.`
  );

  if (!confirmed) return;

  war.status = "ended";
  war.pendingDecision = false;
  war.resolution = "conquest";
  war.ended = dateString();

  game.territories.annexed.push(targetCode);

  if (!game.territories.controlled.includes(targetCode)) {
    game.territories.controlled.push(targetCode);
  }

  // The annexed country is no longer treated as a separate diplomatic state.
  delete game.diplomacy.relations[targetCode];
  game.diplomacy.sanctions = game.diplomacy.sanctions.filter(code => code !== targetCode);
  game.diplomacy.tradeAgreements = game.diplomacy.tradeAgreements.filter(code => code !== targetCode);

  // Annexation brings economic value, but integration has an immediate cost.
  const annexedGDP = Math.max(0, Number(targetCountry.gdp) || 0);
  const integrationCost = Math.max(2, game.economy.gdp * 0.035);

  game.economy.gdp += annexedGDP * 0.65;
  game.economy.treasury -= integrationCost;
  game.economy.debt += integrationCost * 0.4;
  game.economy.growth = clamp(game.economy.growth - 1.2, -8, 10);
  game.economy.unemployment = clamp(game.economy.unemployment + 0.8, 1, 35);

  // Domestic and international consequences.
  game.politics.approval = clamp(game.politics.approval - 8, 0, 100);
  game.politics.stability = clamp(game.politics.stability - 12, 0, 100);
  game.politics.publicTrust = clamp(game.politics.publicTrust - 6, 0, 100);
  game.politics.protests = clamp(game.politics.protests + 10, 0, 100);

  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding - 22,
    0,
    100
  );

  for (const code of Object.keys(game.diplomacy.relations)) {
    game.diplomacy.relations[code] = clamp(
      game.diplomacy.relations[code] - 8,
      -100,
      100
    );
  }

  game.military.morale = clamp(game.military.morale - 8, 0, 100);
  game.military.readiness = clamp(game.military.readiness - 12, 0, 100);

  activity(
    `${war.targetName} was annexed and incorporated into ${game.countryName}. The government faces international condemnation, integration costs and domestic instability.`
  );

  markTerritorialChange(
    targetCode,
    `${war.targetName} has been annexed by ${game.countryName}. Its territory is now shown as part of your country.`
  );

  notify(`${war.targetName} annexed. Major consequences are now in effect.`);
  renderAll();

  if (mapStarted) updateMapGameState(game);
}

function handleWarAction(action) {
  const war = activeWar();
  const pending = pendingWarResolution();

  if (action === "limited" && pending) {
    resolveLimitedOperation(pending);
    return;
  }

  if (action === "conquer" && pending) {
    resolveConquest(pending);
    return;
  }

  if (!war) return;

  if (action === "negotiate") {
    if (war.months < 2) {
      notify("Negotiations are unlikely to be available this early in the conflict.");
      return;
    }

    const chance = clamp(
      50 + war.score * 0.35 - war.exhaustion * 0.2,
      10, 90
    );

    if (Math.random() * 100 <= chance) {
      finishWar(war, war.score >= 15 ? "favourable" : "stalemate");
      if (war.status === "ended") {
        activity(`Your government secured a negotiated end to the war with ${war.targetName}.`);
      }
    } else {
      war.exhaustion = clamp(war.exhaustion + 5, 0, 100);
      game.diplomacy.internationalStanding = clamp(
        game.diplomacy.internationalStanding - 1, 0, 100
      );
      activity(`Peace negotiations with ${war.targetName} failed.`);
      notify("Negotiations failed. The war continues.");
    }
  }

  if (action === "ceasefire") {
    if (war.months < 3) {
      notify("A ceasefire request is not yet available.");
      return;
    }

    war.status = "ended";
    war.outcome = "stalemate";
    war.resolution = "ceasefire";
    war.ended = dateString();
    war.pendingDecision = false;

    game.military.morale = clamp(game.military.morale - 2, 0, 100);
    game.military.readiness = clamp(game.military.readiness - 4, 0, 100);

    activity(`A ceasefire ended the active conflict with ${war.targetName}. No territory changed ownership.`);
    markTerritorialChange(war.target, `Ceasefire concluded in ${war.targetName}. No annexation took place.`);
    notify("Ceasefire agreed. The war has ended.");
  }

  renderAll();
}

function appointDefenceMinister() {
  if (game.flags.opposition) {
    notify("You cannot appoint ministers while in opposition.");
    return;
  }

  const name = prompt("Enter the new Defence Minister's name:");
  if (!name?.trim()) return;

  const current = defenceMinister();

  if (current) {
    current.name = name.trim();
    current.competence = Math.round(rand(55, 90));
    current.loyalty = Math.round(rand(50, 90));
  } else {
    game.government.ministers.push({
      name: name.trim(),
      role: "Defence",
      competence: Math.round(rand(55, 90)),
      loyalty: Math.round(rand(50, 90))
    });
  }

  activity(`${name.trim()} was appointed as Defence Minister.`);
  renderAll();
  notify("Defence Minister appointed.");
}

function updateWarBudgetPreview() {
  const value = Number($("warDefenceSlider")?.value || 15);
  text("warDefenceValue", `${value}%`);

  const current = game?.government.budget;
  if (!current) return;

  const difference = value - current.defence;
  text(
    "defenceBudgetImpact",
    difference > 0
      ? `Increasing defence by ${difference} percentage points. Other spending allocations will be reduced proportionally.`
      : difference < 0
        ? `Reducing defence by ${Math.abs(difference)} percentage points. The freed allocation will return to other priorities.`
        : "No change to the current defence allocation."
  );
}

function applyWarBudget() {
  if (game.flags.opposition) {
    notify("Your government is in opposition.");
    return;
  }

  const budget = game.government.budget;
  const nextDefence = Number($("warDefenceSlider").value);
  const oldDefence = budget.defence;
  const difference = nextDefence - oldDefence;

  if (difference > 0) {
    const otherKeys = Object.keys(budget).filter(key => key !== "defence");
    const totalOther = otherKeys.reduce((sum, key) => sum + budget[key], 0);

    if (totalOther < difference) {
      notify("There is not enough allocation in other departments to fund this increase.");
      return;
    }

    otherKeys.forEach(key => {
      const reduction = difference * (budget[key] / totalOther);
      budget[key] = Math.max(0, budget[key] - reduction);
    });
  } else if (difference < 0) {
    budget.reserve += Math.abs(difference);
  }

  budget.defence = nextDefence;

  activity(`Defence allocation changed from ${oldDefence}% to ${nextDefence}%.`);
  renderAll();
  notify("Defence budget updated. Other spending priorities have been adjusted.");
}

function applyConscription() {
  if (game.flags.opposition) {
    notify("Your government is in opposition.");
    return;
  }

  const level = Number($("conscriptionLevel").value);
  game.military.conscription = level;

  const labels = ["No conscription", "Limited conscription", "Broad conscription"];

  activity(`The government introduced ${labels[level].toLowerCase()}.`);

  if (level === 1) {
    game.politics.approval = clamp(game.politics.approval - 1, 0, 100);
  }

  if (level === 2) {
    game.politics.approval = clamp(game.politics.approval - 3, 0, 100);
    game.economy.growth = clamp(game.economy.growth - 0.3, -8, 10);
  }

  renderAll();
  notify(`${labels[level]} implemented.`);
}

/* =========================
   POLICIES
========================= */

function updateActivePolicies() {
  game.policies.forEach(policy => policy.remaining--);

  const completed = game.policies.filter(policy => policy.remaining <= 0);

  completed.forEach(policy => {
    activity(`${policy.name} has completed its implementation period.`);
  });

  game.policies = game.policies.filter(policy => policy.remaining > 0);
}

function selectPolicy(key) {
  const policy = POLICY_DATA[key];
  if (!policy) return;

  selectedPolicy = key;

  html("policyDetails", `
    <h3>${esc(policy.name)}</h3>
    <p>${esc(policy.description)}</p>
    <p><strong>Estimated cost:</strong> ${policy.cost} treasury units</p>
    <p><strong>Implementation period:</strong> ${policy.duration} months</p>
    <h4>Potential benefits</h4>
    <ul>${policy.benefits.map(item => `<li>${esc(item)}</li>`).join("")}</ul>
    <h4>Risks and challenges</h4>
    <ul>${policy.risks.map(item => `<li>${esc(item)}</li>`).join("")}</ul>
    <button id="implementPolicy" class="primary-btn" ${game.flags.opposition ? "disabled" : ""}>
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
    remaining: policy.duration,
    growth: policy.growth,
    approval: policy.approval
  });

  activity(`Parliamentary process began for ${policy.name}.`);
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

  const next = {};
  for (const key of Object.keys(game.government.budget)) {
    next[key] = Number($(`budget-${key}`)?.value ?? game.government.budget[key]);
  }

  const total = Object.values(next).reduce((a, b) => a + b, 0);

  if (total > 100) {
    notify(`Your allocations total ${fmt(total)}%. Maximum is 100%.`);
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

  if ((game.territories.annexed || []).includes(target)) {
    notify("This territory is now part of your country.");
    return;
  }

  const relations = game.diplomacy.relations;
  const current = Number(relations[target] ?? 0);

  if (action === "improve") relations[target] = clamp(current + 8, -100, 100);

  if (action === "trade") {
    relations[target] = clamp(current + 4, -100, 100);
    game.economy.trade += 2;
    if (!game.diplomacy.tradeAgreements.includes(target)) {
      game.diplomacy.tradeAgreements.push(target);
    }
  }

  if (action === "condemn") relations[target] = clamp(current - 7, -100, 100);

  if (action === "sanction") {
    if (game.diplomacy.sanctions.includes(target)) {
      notify("Already sanctioned.");
      return;
    }
    relations[target] = clamp(current - 15, -100, 100);
    game.diplomacy.sanctions.push(target);
  }

  activity(`Diplomatic action "${action}" taken regarding ${COUNTRIES[target].name}.`);
  renderAll();
}

/* =========================
   ELECTIONS
========================= */

function elections() {
  const p = game.politics;
  const elapsed = game.monthNumber - p.lastElection;

  if (p.midterm && game.countryCode === "USA" && elapsed === 24) {
    const result = clamp(p.approval + rand(-12, 12), 0, 100);
    p.parliament = clamp(p.parliament + (result < 45 ? -12 : 5), 0, 100);

    game.events.unshift({
      title: "Midterm election results",
      description: `The governing party received an estimated ${fmt(result)}% support.`,
      date: dateString(),
      resolved: true
    });
  }

  if (elapsed >= p.electionCycle) {
    const result = clamp(
      p.approval + (p.stability - 50) * 0.15 + rand(-10, 10),
      0, 100
    );

    const won = result >= 45;

    p.electionResults.push({ year: game.year, result, won });
    p.lastElection = game.monthNumber;
    p.governmentStatus = won ? "Re-elected" : "Defeated";
    p.parliament = clamp(won ? 45 + result * 0.45 : 35 + result * 0.3, 5, 95);

    game.flags.opposition = !won;
    game.role = won ? "Head of Government" : "Opposition Leader";

    activity(won ? "Your government won the general election." : "Your government lost the general election.");

    game.events.unshift({
      title: "General election results",
      description: won ? "Your party retained office." : "Your party lost office and moved into opposition.",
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
    const template = pick(available.length ? available : EVENT_TEMPLATES);
    const event = structuredClone(template);

    if (available.length) available.splice(available.indexOf(template), 1);

    event.date = dateString();
    event.resolved = false;
    event.id = crypto.randomUUID();

    game.events.unshift(event);
  }

  game.events = game.events.slice(0, 60);
}

function resolveEvent(selectedEvent, index) {
  if (!selectedEvent || selectedEvent.resolved) return;

  const choice = selectedEvent.choices?.[index];
  if (!choice) return;

  const effects = choice.effects || {};
  const p = game.politics;
  const e = game.economy;

  p.approval = clamp(p.approval + (effects.approval || 0), 0, 100);
  p.stability = clamp(p.stability + (effects.stability || 0), 0, 100);
  p.parliament = clamp(p.parliament + (effects.parliament || 0), 0, 100);

  e.treasury += effects.treasury || 0;
  e.inflation = clamp(e.inflation + (effects.inflation || 0), -1, 40);
  e.growth = clamp(e.growth + (effects.growth || 0), -8, 10);
  e.trade = clamp(e.trade + (effects.trade || 0), -100, 100);

  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding + (effects.standing || 0),
    0, 100
  );

  selectedEvent.resolved = true;
  selectedEvent.choice = choice.label;
  selectedEvent.resolvedDate = dateString();

  activity(`Decision: ${choice.label}. ${choice.description}`);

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
  activity(`${minister.name} was dismissed as Minister of ${minister.role}.`);
  renderAll();
}

function appointMinister() {
  if (game.flags.opposition || game.government.ministers.length >= 8) return;

  const name = prompt("Minister's name?");
  if (!name?.trim()) return;

  const occupied = game.government.ministers.map(m => m.role);
  const role = MINISTER_ROLES.find(r => !occupied.includes(r)) || "Minister without portfolio";

  game.government.ministers.push({
    name: name.trim(),
    role,
    competence: Math.round(rand(45, 85)),
    loyalty: Math.round(rand(45, 90))
  });

  activity(`${name.trim()} was appointed as Minister of ${role}.`);
  renderAll();
}

/* =========================
   OVERVIEW DISPLAY
========================= */

function renderOverview() {
  const e = game.economy;
  const p = game.politics;

  html("nationalSituation", `
    <p>Economic growth: ${fmt(e.growth)}%</p>
    <p>Political stability: ${fmt(p.stability)}/100</p>
    <p>Public trust: ${fmt(p.publicTrust)}/100</p>
    <p>Protests: ${fmt(p.protests)}/100</p>
  `);

  html("governmentSummary", `
    <p>Leader: ${esc(game.leader)}</p>
    <p>Party: ${esc(game.party)}</p>
    <p>Position: ${esc(game.role)}</p>
    <p>Parliament: ${fmt(p.parliament)}%</p>
  `);

  html("politicalSituation", `
    <p>Approval: ${fmt(p.approval)}%</p>
    <p>Stability: ${fmt(p.stability)}</p>
    <p>Corruption: ${fmt(p.corruption)}</p>
    <p>Opposition strength: ${fmt(p.oppositionStrength)}</p>
  `);

  html("electionCalendar", `
    <p>Next general election in approximately ${Math.max(0, p.electionCycle - (game.monthNumber - p.lastElection))} months.</p>
    <p>Status: ${esc(p.governmentStatus)}</p>
  `);

  html("latestDevelopments", game.activity.slice(0, 6).map(item => `
    <div class="activity-item">
      <small>${esc(item.date)}</small>
      <p>${esc(item.message)}</p>
    </div>
  `).join("") || "<p>No recent developments.</p>");
}

/* =========================
   GOVERNMENT DISPLAY
========================= */

function renderGovernment() {
  html("ministerList",
    game.government.ministers.map((minister, index) => `
      <div class="minister">
        <strong>${esc(minister.role)}</strong>
        <p>${esc(minister.name)}</p>
        <p>Competence: ${minister.competence} · Loyalty: ${minister.loyalty}</p>
        ${game.flags.opposition ? "" : `<button class="danger-btn" data-dismiss="${index}">Dismiss</button>`}
      </div>
    `).join("") +
    (!game.flags.opposition && game.government.ministers.length < 8
      ? `<button id="appointMinister" class="secondary-btn">APPOINT MINISTER</button>`
      : "")
  );

  html("parliamentInfo", `
    <p>Parliamentary support: ${fmt(game.politics.parliament)}%</p>
    <p>Government status: ${esc(game.politics.governmentStatus)}</p>
  `);

  html("policyList", Object.entries(POLICY_DATA).map(([key, policy]) => `
    <div class="policy-card">
      <h4>${esc(policy.name)}</h4>
      <p>${esc(policy.description)}</p>
      <button class="secondary-btn" data-policy="${key}">VIEW REFORM</button>
    </div>
  `).join(""));

  text("governmentWarning", game.flags.opposition ? "You are currently in opposition." : "");
}

/* =========================
   ECONOMY DISPLAY
========================= */

function renderEconomy() {
  const e = game.economy;

  html("economicOutlook", `
    <p>GDP index: ${fmt(e.gdp, 2)}</p>
    <p>Growth: ${fmt(e.growth)}%</p>
    <p>Inflation: ${fmt(e.inflation)}%</p>
    <p>Unemployment: ${fmt(e.unemployment)}%</p>
    <p>Debt: ${fmt(e.debt)}%</p>
    <p>Treasury: ${fmt(e.treasury)}</p>
    <p>Budget balance: ${fmt(e.budgetBalance)}</p>
  `);

  const sectors = [
    ["Infrastructure", e.infrastructure],
    ["Industry", e.industry],
    ["Education", e.education],
    ["Healthcare", e.healthcare],
    ["Public services", e.publicServices]
  ];

  html("sectorList", sectors.map(([name, value]) => `
    <p>${name}: ${fmt(value)}/100</p>
    <div class="progress-track"><div class="progress-fill" style="width:${clamp(value, 0, 100)}%"></div></div>
  `).join(""));

  html("budgetControls", Object.entries(game.government.budget).map(([key, value]) => `
    <label class="budget-control">
      <span>${esc(key)}</span>
      <strong id="budget-value-${key}">${fmt(value, 0)}%</strong>
      <input type="range" min="0" max="50" step="1" id="budget-${key}" value="${value}" ${game.flags.opposition ? "disabled" : ""}>
    </label>
  `).join(""));

  Object.keys(game.government.budget).forEach(key => {
    $(`budget-${key}`)?.addEventListener("input", event => {
      text(`budget-value-${key}`, `${event.target.value}%`);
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
      .filter(([code]) => code !== game.countryCode && !(game.territories.annexed || []).includes(code))
      .map(([code, country]) => `
        <option value="${code}">${esc(country.flag)} ${esc(country.name)}</option>
      `).join("");

    if (oldValue && oldValue !== game.countryCode && !(game.territories.annexed || []).includes(oldValue)) {
      select.value = oldValue;
    }
  }

  html("diplomacyList", Object.entries(game.diplomacy.relations).map(([code, value]) => `
    <div class="diplomacy-item">
      <strong>${esc(COUNTRIES[code]?.name || code)}</strong>
      <p>Relationship: ${fmt(value)}/100</p>
    </div>
  `).join("") || "<p>No diplomatic relationships recorded.</p>");

  text("internationalStanding", `${fmt(game.diplomacy.internationalStanding)}/100`);

  html("sanctionsList", game.diplomacy.sanctions.map(code => `
    <p>${esc(COUNTRIES[code]?.name || code)}</p>
  `).join("") || "<p>No active sanctions.</p>");
}

/* =========================
   WAR DISPLAY
========================= */

function renderWar() {
  const war = activeWar();
  const pending = pendingWarResolution();

  const minister = defenceMinister();
  html("militaryStats", `
    <p>Readiness: ${fmt(game.military.readiness)}/100</p>
    <div class="progress-track"><div class="progress-fill" style="width:${game.military.readiness}%"></div></div>
    <p>Morale: ${fmt(game.military.morale)}/100</p>
    <div class="progress-track"><div class="progress-fill" style="width:${game.military.morale}%"></div></div>
    <p>Defence capacity: ${fmt(game.military.defenceCapacity)}/100</p>
    <div class="progress-track"><div class="progress-fill" style="width:${game.military.defenceCapacity}%"></div></div>
    <p>National manpower index: ${fmt(game.military.manpower)}</p>
  `);

  html("defenceMinisterInfo", minister
    ? `<p><strong>${esc(minister.name)}</strong></p><p>Competence: ${minister.competence}/100</p><p>Loyalty: ${minister.loyalty}/100</p>`
    : "<p>No Defence Minister currently appointed.</p>"
  );

  const target = $("warTarget");
  if (target) {
    const oldValue = target.value;
    target.innerHTML = Object.entries(COUNTRIES)
      .filter(([code]) => code !== game.countryCode && !(game.territories.annexed || []).includes(code))
      .map(([code, country]) => `
        <option value="${code}">${esc(country.flag)} ${esc(country.name)}</option>
      `).join("");
    if (oldValue && oldValue !== game.countryCode && !(game.territories.annexed || []).includes(oldValue)) target.value = oldValue;
  }

  const slider = $("warDefenceSlider");
  if (slider) slider.value = game.government.budget.defence;
  updateWarBudgetPreview();

  const conscription = $("conscriptionLevel");
  if (conscription) conscription.value = String(game.military.conscription);
  renderConscriptionInfo();

  if (pending) {
    html("activeWar", `
      <div class="war-status">MILITARY VICTORY</div>
      <h2>${esc(pending.targetName)}</h2>
      <p>Your government has achieved a favourable military result.</p>
      <p><strong>Declared political objective:</strong> ${esc(pending.objective)}</p>
      <p>The conflict is paused until you decide what happens next.</p>

      <div class="policy-card">
        <h3>Option 1: Limited Operation and Withdrawal</h3>
        <p>Declare the political objective achieved, end the conflict and withdraw. The other country remains independent and keeps its territory. Diplomatic relations may gradually recover.</p>
        <button class="primary-btn" data-war-action="limited">ACHIEVE OBJECTIVE AND WITHDRAW</button>
      </div>

      <div class="policy-card">
        <h3>Option 2: Conquest and Annexation</h3>
        <p>Annex the entire country. Its territory becomes part of your country on the map. Expect major international backlash, resistance, instability and long-term integration costs.</p>
        <button class="danger-btn" data-war-action="conquer">ANNEX THE COUNTRY</button>
      </div>
    `);
  } else if (!war) {
    html("activeWar", `
      <p>Your country is not currently involved in an active war.</p>
      <p class="muted">You can prepare your national defence or declare war on another country.</p>
      ${game.territories.annexed.length
        ? `<p><strong>Annexed territories:</strong> ${game.territories.annexed.map(code => esc(COUNTRIES[code]?.name || code)).join(", ")}</p>`
        : ""}
    `);
  } else {
    const scoreLabel = war.score > 15
      ? "Favourable strategic position"
      : war.score < -15
        ? "Unfavourable strategic position"
        : "Contested strategic position";

    html("activeWar", `
      <div class="war-status">ACTIVE CONFLICT</div>
      <h2>${esc(war.targetName)}</h2>
      <p>Political objective: ${esc(war.objective)}</p>
      <p>Started: ${esc(war.started)}</p>
      <p>Duration: ${war.months} months</p>
      <p>Strategic position: ${scoreLabel}</p>
      <strong>${fmt(war.score)}/100</strong>
      <div class="progress-track"><div class="progress-fill" style="width:${(war.score + 100) / 2}%"></div></div>
      <p>War exhaustion: ${fmt(war.exhaustion)}/100</p>
      <div class="progress-track"><div class="progress-fill" style="width:${war.exhaustion}%"></div></div>
      <p>Humanitarian pressure: ${fmt(war.humanitarianPressure)}/100</p>
      <div class="button-stack">
        <button class="secondary-btn" data-war-action="negotiate">SEEK PEACE NEGOTIATIONS</button>
        <button class="danger-btn" data-war-action="ceasefire">REQUEST CEASEFIRE</button>
      </div>
    `);
  }

  html("warHistory", (game.wars || []).filter(item => item.status !== "active" && item.status !== "awaiting_decision").map(item => `
    <div class="activity-item">
      <strong>${esc(item.targetName)}</strong>
      <p>Duration: ${item.months} months</p>
      <p>Outcome: ${esc(item.outcome || "Unresolved")}</p>
      <p>Resolution: ${esc(
        item.resolution === "limited_operation" ? "Limited operation and withdrawal" :
        item.resolution === "conquest" ? "Conquest and annexation" :
        item.resolution === "ceasefire" ? "Ceasefire" :
        item.resolution === "negotiated" ? "Negotiated settlement" :
        "No territorial change"
      )}</p>
      <small>${esc(item.started)} – ${esc(item.ended || "")}</small>
    </div>
  `).join("") || "<p>No completed wars.</p>");

  $("declareWar")?.toggleAttribute("disabled", !!war || !!pending || game.flags.opposition);
  $("appointDefenceMinister")?.toggleAttribute("disabled", game.flags.opposition);
  $("applyWarBudget")?.toggleAttribute("disabled", game.flags.opposition);
  $("applyConscription")?.toggleAttribute("disabled", game.flags.opposition);
}

function renderConscriptionInfo() {
  const level = Number($("conscriptionLevel")?.value || 0);

  const descriptions = [
    "No compulsory national service. Lower political and economic disruption.",
    "Limited conscription. Some additional manpower, with moderate effects on approval and employment.",
    "Broad conscription. Greater manpower availability but significant pressure on households, employment and public support."
  ];

  text("conscriptionInfo", descriptions[level]);
}

/* =========================
   EVENTS DISPLAY
========================= */

function renderEvents() {
  html("eventFeed", game.events.map(event => {
    const isPending = !event.resolved;

    return `
      <article class="panel event-item">
        <small>${esc(event.category || "DEVELOPMENT")} · ${esc(event.date)}</small>
        <h3>${esc(event.title)}</h3>
        <p>${esc(event.description)}</p>
        ${isPending
          ? `<div class="event-choices">${event.choices.map((choice, index) => `
              <div class="policy-card">
                <h4>${esc(choice.label)}</h4>
                <p>${esc(choice.description)}</p>
                <button class="secondary-btn" data-event-id="${esc(event.id)}" data-event-choice="${index}">
                  CHOOSE THIS RESPONSE
                </button>
              </div>
            `).join("")}</div>`
          : `<p class="muted">Resolved ${event.choice ? ` · Decision: ${esc(event.choice)}` : ""}</p>`
        }
      </article>
    `;
  }).join("") || "<p>No events recorded.</p>");
}

/* =========================
   AI ADVISER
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
    date: dateString(),
    economy: game.economy,
    politics: game.politics,
    government: game.government,
    diplomacy: game.diplomacy,
    military: game.military,
    wars: game.wars,
    policies: game.policies,
    recentEvents: game.events.slice(0, 6)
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
        console.warn("Local adviser error:", error);
      }
    }

    if (!reply) {
      reply = localAdvice(message);
      text("aiStatus", "Built-in rules-based adviser active");
    }

    sendMessage("assistant", reply);
  } catch (error) {
    console.error(error);
    sendMessage("assistant", "I couldn't process that question. Please try again.");
  } finally {
    aiBusy = false;
    if (sendButton) sendButton.disabled = false;
  }
}

function localAdvice(message) {
  const query = message.toLowerCase();
  const e = game.economy;
  const p = game.politics;
  const war = activeWar();
  const pending = pendingWarResolution();

  if (query.includes("war") || query.includes("military") || query.includes("defence")) {
    if (pending) {
      return `Your country has achieved a favourable result against ${pending.targetName}. Your government must choose between ending the limited operation and withdrawing, or annexing the country. Annexation would have serious diplomatic, economic and domestic consequences.`;
    }

    if (war) {
      return `Your country is at war with ${war.targetName}. The conflict has lasted ${war.months} months. Its current strategic position is ${fmt(war.score)}, with war exhaustion at ${fmt(war.exhaustion)}. Defence receives ${game.government.budget.defence}% of your budget. Consider the economic, political and diplomatic costs before continuing.`;
    }

    return `Your military readiness is ${fmt(game.military.readiness)}/100 and defence capacity is ${fmt(game.military.defenceCapacity)}/100. Defence receives ${game.government.budget.defence}% of your budget. You are not currently at war.`;
  }

  if (query.includes("education") || query.includes("school")) {
    return `Education is currently ${fmt(e.education)}/100. Your education budget allocation is ${fmt(game.government.budget.education)}%. Investment can strengthen long-term productivity, but it competes with other spending priorities.`;
  }

  if (query.includes("inflation") || query.includes("prices")) {
    return `Inflation is currently ${fmt(e.inflation)}%. Monitor supply constraints, spending and the effects of investment. Targeted support may be preferable to broad measures.`;
  }

  if (query.includes("unemployment") || query.includes("jobs")) {
    return `Unemployment is ${fmt(e.unemployment)}%, while economic growth is ${fmt(e.growth)}%. Productive investment and business activity may support employment, although results take time.`;
  }

  if (query.includes("debt") || query.includes("budget") || query.includes("spending")) {
    return `Your debt is ${fmt(e.debt)}% of GDP. Treasury: ${fmt(e.treasury)}. Current budget balance: ${fmt(e.budgetBalance)}. Persistent deficits can increase debt, while abrupt spending cuts may weaken services and growth.`;
  }

  if (query.includes("election") || query.includes("approval") || query.includes("protest")) {
    return `Government approval is ${fmt(p.approval)}%, parliamentary support is ${fmt(p.parliament)}%, public trust is ${fmt(p.publicTrust)}/100 and protests are at ${fmt(p.protests)}/100.`;
  }

  if (query.includes("diplomacy") || query.includes("sanction") || query.includes("foreign")) {
    return `Your international standing is ${fmt(game.diplomacy.internationalStanding)}/100. You have ${game.diplomacy.sanctions.length} active sanctions. Consider the diplomatic and economic consequences of each action.`;
  }

  return `Your current situation in ${game.countryName}: growth ${fmt(e.growth)}%, inflation ${fmt(e.inflation)}%, unemployment ${fmt(e.unemployment)}%, debt ${fmt(e.debt)}% of GDP and approval ${fmt(p.approval)}%. Ask about the economy, government, diplomacy or war for a focused assessment.`;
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
    `${COUNTRIES[game.countryCode]?.flag || ""} ${game.countryName}`
  );

  text("leaderHeading", `${game.leader} — ${game.role}`);

  text("metricGDP", fmt(game.economy.gdp, 2));
  text("metricInflation", `${fmt(game.economy.inflation)}%`);
  text("metricUnemployment", `${fmt(game.economy.unemployment)}%`);
  text("metricApproval", `${fmt(game.politics.approval)}%`);
  text("metricDebt", `${fmt(game.economy.debt)}%`);
  text("metricBalance", fmt(game.economy.budgetBalance, 2));
  text("metricTreasury", fmt(game.economy.treasury));

  renderOverview();
  renderGovernment();
  renderEconomy();
  renderDiplomacy();
  renderWar();
  renderEvents();

  html("activityLog", game.activity.slice(0, 25).map(item => `
    <div class="activity-item">
      <small>${esc(item.date)}</small>
      <p>${esc(item.message)}</p>
    </div>
  `).join(""));

  if (mapStarted) updateMapGameState(game);
}

document.addEventListener("DOMContentLoaded", initialise);

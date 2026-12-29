
import {
  COUNTRIES,
  START_YEAR,
  INITIAL_MINISTERS,
  MINISTER_ROLES,
  POLICY_DATA,
  EVENT_TEMPLATES
} from "./data.js";

"use strict";

/* =========================================================
   WORLDSTATE — MAIN GAME ENGINE
   Local simulation, politics, economy, diplomacy and events.
   No player accounts. Game saves locally in the browser.
   ========================================================= */

const SAVE_KEY = "worldstate_save_v1";
const AI_ENDPOINT = "/api/advisor";

const $ = (id) => document.getElementById(id);

const clamp = (value, min, max) =>
  Math.max(min, Math.min(max, Number(value) || 0));

const random = (min, max) => Math.random() * (max - min) + min;

const choose = (items) =>
  items[Math.floor(Math.random() * items.length)];

const escapeHTML = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

const number = (value, decimals = 1) =>
  Number(value || 0).toFixed(decimals);

const signed = (value, decimals = 1) =>
  `${value >= 0 ? "+" : ""}${number(value, decimals)}`;

const countryNames = Object.keys(COUNTRIES);

let game = null;
let activeTab = "overview";
let pendingEvent = null;

/* =========================================================
   COUNTRY AND GAME INITIALISATION
   ========================================================= */

function createInitialGame(countryCode) {
  const source = COUNTRIES[countryCode];

  if (!source) {
    alert("Please select a valid country.");
    return null;
  }

  const country = structuredClone(source);

  return {
    version: 1,
    countryCode,
    countryName: country.name || countryCode,
    month: 1,
    year: START_YEAR,
    monthNumber: 0,

    leader: country.leader || "Head of Government",
    role: "Head of Government",
    party: country.party || "Governing Party",

    economy: {
      gdp: Number(country.gdp) || 1,
      inflation: Number(country.inflation) || 2,
      unemployment: Number(country.unemployment) || 5,
      debt: Number(country.debt) || 60,
      budgetBalance: Number(country.budgetBalance) || 0,
      treasury: Number(country.treasury) || 100,
      trade: Number(country.trade) || 0,
      growth: 1.5,
      investment: 50,
      publicServices: 60,
      infrastructure: 50,
      industry: 50,
      education: 50,
      healthcare: 50
    },

    politics: {
      approval: Number(country.approval) || 50,
      stability: Number(country.stability) || 70,
      parliament: Number(country.parliament) || 50,
      oppositionStrength: 40,
      corruption: 20,
      publicTrust: 50,
      protests: 0,
      lastElection: 0,
      electionCycle: Number(country.electionCycle) || 48,
      midterm: Boolean(country.midterm),
      electionResults: [],
      governmentStatus: "In office"
    },

    diplomacy: {
      relations: structuredClone(country.relations || {}),
      sanctions: [],
      tradeAgreements: [],
      alliances: [],
      internationalStanding: 50
    },

    government: {
      ministers: structuredClone(INITIAL_MINISTERS || []),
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

    military: {
      readiness: 55,
      morale: 65,
      defenceCapacity: 50,
      activeConflict: false
    },

    territories: {
      controlled: [],
      disputed: [],
      lost: []
    },

    events: [],
    activity: [
      `You took office in ${country.name || countryCode}.`,
      "Your government has begun its first term."
    ],

    policies: [],
    flags: {
      gameOver: false,
      opposition: false,
      firstTurn: true
    }
  };
}

function initialise() {
  populateCountrySelect();

  $("startButton")?.addEventListener("click", startGame);
  $("nextTurnButton")?.addEventListener("click", advanceTurn);
  $("saveGame")?.addEventListener("click", saveGame);
  $("loadGame")?.addEventListener("click", loadGame);
  $("newGame")?.addEventListener("click", confirmNewGame);

  $("applyBudget")?.addEventListener("click", applyBudget);
  $("sendChat")?.addEventListener("click", sendAdvisorMessage);

  $("chatInput")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendAdvisorMessage();
    }
  });

  $("navigation")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-tab]");
    if (button) switchTab(button.dataset.tab);
  });

  document.addEventListener("click", handleDelegatedClicks);

  const saved = localStorage.getItem(SAVE_KEY);

  if (saved) {
    showNotification("A saved game is available. Select Load Game to continue.");
  }

  renderCountryPreview();
}

function populateCountrySelect() {
  const select = $("countrySelect");
  if (!select) return;

  select.innerHTML = countryNames.map((code) => {
    const country = COUNTRIES[code];
    return `<option value="${escapeHTML(code)}">
      ${escapeHTML(country.flag || "")} ${escapeHTML(country.name || code)}
    </option>`;
  }).join("");

  select.addEventListener("change", renderCountryPreview);
}

function renderCountryPreview() {
  const select = $("countrySelect");
  const preview = $("countryPreview");

  if (!select || !preview) return;

  const country = COUNTRIES[select.value];
  if (!country) return;

  preview.innerHTML = `
    <h3>${escapeHTML(country.flag || "")} ${escapeHTML(country.name || select.value)}</h3>
    <p>${escapeHTML(country.system || "Political system not specified")}</p>
    <p>Leader: ${escapeHTML(country.leader || "Not specified")}</p>
    <p>Governing party: ${escapeHTML(country.party || "Not specified")}</p>
  `;
}

function startGame() {
  const code = $("countrySelect")?.value;

  game = createInitialGame(code);
  if (!game) return;

  activeTab = "overview";
  pendingEvent = null;

  $("setupScreen")?.classList.add("hidden");
  $("gameScreen")?.classList.remove("hidden");

  addActivity(`WORLDSTATE simulation started: ${game.countryName}.`);
  renderAll();

  showNotification(`You are now governing ${game.countryName}.`);
}

/* =========================================================
   GAME SAVE / LOAD
   ========================================================= */

function saveGame() {
  if (!game) {
    showNotification("There is no active game to save.");
    return;
  }

  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(game));
    showNotification("Game saved on this device.");
    addActivity("Game saved.");
  } catch (error) {
    console.error(error);
    showNotification("Unable to save the game.");
  }
}

function loadGame() {
  try {
    const saved = localStorage.getItem(SAVE_KEY);

    if (!saved) {
      showNotification("No saved game was found.");
      return;
    }

    const parsed = JSON.parse(saved);

    if (!parsed.countryCode || !COUNTRIES[parsed.countryCode]) {
      throw new Error("Invalid save file.");
    }

    game = parsed;
    pendingEvent = null;

    $("setupScreen")?.classList.add("hidden");
    $("gameScreen")?.classList.remove("hidden");

    renderAll();
    showNotification("Saved game loaded.");
  } catch (error) {
    console.error(error);
    showNotification("The saved game could not be loaded.");
  }
}

function confirmNewGame() {
  if (!confirm("Start a new game? Unsaved progress will be lost.")) return;

  game = null;
  pendingEvent = null;

  $("gameScreen")?.classList.add("hidden");
  $("setupScreen")?.classList.remove("hidden");
}

/* =========================================================
   MAIN TURN SYSTEM
   One turn represents one month.
   ========================================================= */

function advanceTurn() {
  if (!game) return;

  if (pendingEvent) {
    showNotification("Resolve the current event before advancing time.");
    switchTab("events");
    return;
  }

  if (game.flags.gameOver) {
    showNotification("This game has ended. Start a new game to continue.");
    return;
  }

  game.monthNumber++;
  game.month++;

  if (game.month > 12) {
    game.month = 1;
    game.year++;
  }

  game.flags.firstTurn = false;

  simulateEconomy();
  simulatePolitics();
  simulateDiplomacy();
  simulateMilitary();
  checkElections();
  generateRandomEvent();

  addActivity(`A new month begins: ${getDateString()}.`);

  renderAll();
  saveGameSilently();
}

function getDateString() {
  const date = new Date(game.year, game.month - 1, 1);
  return date.toLocaleString("en", {
    month: "long",
    year: "numeric"
  });
}

/* =========================================================
   ECONOMY SIMULATION
   ========================================================= */

function simulateEconomy() {
  const e = game.economy;
  const b = game.government.budget;

  const spending = Object.values(b).reduce(
    (total, value) => total + Number(value || 0),
    0
  );

  const overspending = spending > 100;
  const defence = Number(b.defence);
  const healthcare = Number(b.healthcare);
  const education = Number(b.education);
  const infrastructure = Number(b.infrastructure);
  const welfare = Number(b.welfare);
  const industry = Number(b.industry);
  const reserve = Number(b.reserve);

  const policyEffects = game.policies.reduce((total, policy) => {
    total.growth += Number(policy.growth || 0);
    total.approval += Number(policy.approval || 0);
    return total;
  }, { growth: 0, approval: 0 });

  const investmentEffect = (
    infrastructure * 0.009 +
    education * 0.006 +
    industry * 0.012
  );

  const growth =
    1.4 +
    investmentEffect +
    policyEffects.growth -
    e.inflation * 0.12 -
    (game.diplomacy.sanctions.length * 0.3) +
    random(-0.35, 0.35);

  e.growth = clamp(growth, -8, 10);

  e.gdp *= 1 + e.growth / 1200;

  const demandPressure =
    welfare * 0.008 +
    infrastructure * 0.004 +
    (overspending ? 0.5 : 0);

  const inflationChange =
    demandPressure -
    reserve * 0.025 -
    (e.inflation > 5 ? 0.08 : 0) +
    random(-0.12, 0.12);

  e.inflation = clamp(e.inflation + inflationChange, -1, 40);

  const jobCreation =
    industry * 0.012 +
    infrastructure * 0.006 +
    e.growth * 0.05;

  e.unemployment = clamp(
    e.unemployment - jobCreation * 0.08 + random(-0.08, 0.08),
    1,
    35
  );

  const monthlyIncome =
    e.gdp * 0.015 +
    e.trade * 0.002;

  const monthlySpending =
    e.gdp * (spending / 100) * 0.012;

  const balance = monthlyIncome - monthlySpending;

  e.budgetBalance = balance;
  e.treasury += balance;

  if (e.treasury < 0) {
    e.debt += Math.abs(e.treasury) * 0.03;
    e.treasury = 0;
  } else if (balance < 0) {
    e.debt += Math.abs(balance) * 0.15;
  } else {
    e.debt = Math.max(0, e.debt - balance * 0.04);
  }

  e.debt = clamp(e.debt, 0, 300);

  e.publicServices = clamp(
    e.publicServices +
    (healthcare - 20) * 0.015 +
    (education - 15) * 0.01 -
    random(0, 0.2),
    0,
    100
  );

  e.infrastructure = clamp(
    e.infrastructure + (infrastructure - 15) * 0.012,
    0,
    100
  );

  e.industry = clamp(
    e.industry + (industry - 10) * 0.01,
    0,
    100
  );

  e.education = clamp(
    e.education + (education - 15) * 0.01,
    0,
    100
  );

  e.healthcare = clamp(
    e.healthcare + (healthcare - 20) * 0.01,
    0,
    100
  );

  if (game.diplomacy.sanctions.length > 0) {
    e.trade -= game.diplomacy.sanctions.length * 0.15;
  } else {
    e.trade += 0.05;
  }

  e.trade = clamp(e.trade, -100, 100);
}

/* =========================================================
   POLITICAL SIMULATION
   ========================================================= */

function simulatePolitics() {
  const p = game.politics;
  const e = game.economy;

  let approvalChange = 0;

  if (e.growth > 2) approvalChange += 0.3;
  if (e.growth < 0) approvalChange -= 0.5;

  if (e.inflation > 5) approvalChange -= 0.35;
  if (e.inflation > 10) approvalChange -= 0.5;

  if (e.unemployment > 10) approvalChange -= 0.3;
  if (e.unemployment < 5) approvalChange += 0.15;

  if (e.debt > 100) approvalChange -= 0.1;

  approvalChange += game.policies.reduce(
    (sum, policy) => sum + Number(policy.approval || 0) * 0.08,
    0
  );

  approvalChange += random(-0.25, 0.25);

  if (game.flags.opposition) {
    approvalChange -= 0.1;
  }

  p.approval = clamp(p.approval + approvalChange, 0, 100);

  const stabilityChange =
    (p.approval - 50) * 0.008 -
    p.protests * 0.015 -
    p.corruption * 0.002 +
    random(-0.15, 0.15);

  p.stability = clamp(p.stability + stabilityChange, 0, 100);

  p.publicTrust = clamp(
    p.publicTrust +
    (p.approval - p.publicTrust) * 0.03 -
    p.corruption * 0.002,
    0,
    100
  );

  p.protests = clamp(
    p.protests +
    (p.approval < 35 ? 1.5 : -0.8) +
    (e.inflation > 10 ? 0.7 : 0) +
    random(-0.4, 0.4),
    0,
    100
  );

  if (p.stability < 15 && Math.random() < 0.12) {
    addActivity("A serious political crisis is developing.");
    showNotification("Political stability is critically low.");
  }
}

/* =========================================================
   DIPLOMACY SIMULATION
   ========================================================= */

function simulateDiplomacy() {
  const relations = game.diplomacy.relations;

  for (const country of Object.keys(relations)) {
    const value = Number(relations[country]);

    relations[country] = clamp(
      value + random(-0.15, 0.15),
      -100,
      100
    );
  }

  game.diplomacy.internationalStanding = clamp(
    game.diplomacy.internationalStanding -
    game.diplomacy.sanctions.length * 0.2 +
    random(-0.15, 0.15),
    0,
    100
  );
}

/* =========================================================
   MILITARY SIMULATION
   ========================================================= */

function simulateMilitary() {
  const m = game.military;
  const defence = Number(game.government.budget.defence);

  m.readiness = clamp(
    m.readiness + (defence - 15) * 0.025 + random(-0.2, 0.2),
    0,
    100
  );

  m.morale = clamp(
    m.morale +
    (game.politics.approval - 50) * 0.003 +
    random(-0.15, 0.15),
    0,
    100
  );

  m.defenceCapacity = clamp(
    m.defenceCapacity + (defence - 15) * 0.01,
    0,
    100
  );
}

/* =========================================================
   ELECTIONS
   ========================================================= */

function checkElections() {
  const p = game.politics;
  const elapsed = game.monthNumber - p.lastElection;

  if (p.midterm && game.countryCode === "USA" && elapsed === 24) {
    conductMidtermElection();
    return;
  }

  if (elapsed >= p.electionCycle) {
    conductGeneralElection();
  }
}

function conductMidtermElection() {
  const p = game.politics;

  const result = clamp(
    p.approval + random(-12, 12),
    0,
    100
  );

  if (result < 45) {
    p.parliament = clamp(p.parliament - 12, 0, 100);
    addActivity("Midterm elections weakened the governing party's position.");
  } else {
    p.parliament = clamp(p.parliament + 5, 0, 100);
    addActivity("The governing party performed well in the midterm elections.");
  }

  p.electionResults.push({
    type: "Midterm",
    year: game.year,
    result: number(result)
  });

  showNotification(
    result < 45
      ? "Your party suffered losses in the midterms."
      : "Your party performed well in the midterms."
  );
}

function conductGeneralElection() {
  const p = game.politics;

  const result = clamp(
    p.approval +
    (p.stability - 50) * 0.15 +
    random(-10, 10),
    0,
    100
  );

  const won = result >= 45;

  p.electionResults.push({
    type: "General election",
    year: game.year,
    result: number(result),
    won
  });

  p.lastElection = game.monthNumber;

  if (won) {
    p.governmentStatus = "Re-elected";
    p.parliament = clamp(45 + result * 0.45, 10, 95);
    game.flags.opposition = false;
    game.role = "Head of Government";

    addActivity("Your party won the general election and retained power.");
    showNotification("Election victory. Your government remains in office.");
  } else {
    p.governmentStatus = "Defeated";
    p.parliament = clamp(35 + result * 0.3, 5, 80);
    game.flags.opposition = true;
    game.role = "Opposition Leader";

    addActivity("Your party lost the general election. You are now the opposition leader.");
    showNotification("Election defeat. Your government has lost office.");
  }
}

/* =========================================================
   POLICY SYSTEM
   ========================================================= */

function applyPolicy(policyKey) {
  if (!game || game.flags.opposition) {
    showNotification("You cannot introduce government policy while in opposition.");
    return;
  }

  const policy = POLICY_DATA?.[policyKey];

  if (!policy) {
    showNotification("That policy is not available.");
    return;
  }

  if (game.policies.some((item) => item.key === policyKey)) {
    showNotification("This policy has already been introduced.");
    return;
  }

  const cost = Number(policy.cost || 0);

  if (game.economy.treasury < cost) {
    showNotification("Your government does not have enough treasury funds.");
    return;
  }

  game.economy.treasury -= cost;

  game.policies.push({
    key: policyKey,
    name: policy.name || policy.title || policyKey,
    growth: Number(policy.growth || 0),
    approval: Number(policy.approval || 0),
    cost
  });

  addActivity(`Your government introduced ${policy.name || policyKey}.`);
  showNotification(`${policy.name || "Policy"} introduced.`);
  renderAll();
}

/* =========================================================
   BUDGET SYSTEM
   ========================================================= */

function applyBudget() {
  if (!game) return;

  if (game.flags.opposition) {
    showNotification("You cannot change the national budget while in opposition.");
    return;
  }

  const fields = [
    "defence",
    "healthcare",
    "education",
    "infrastructure",
    "welfare",
    "industry",
    "reserve"
  ];

  const newBudget = {};

  for (const field of fields) {
    const input = $(`budget-${field}`);
    newBudget[field] = clamp(input?.value ?? game.government.budget[field], 0, 100);
  }

  const total = Object.values(newBudget).reduce((sum, value) => sum + value, 0);

  if (total > 100) {
    showNotification(`Your budget totals ${number(total)}%. It cannot exceed 100%.`);
    return;
  }

  game.government.budget = newBudget;

  addActivity("Your government revised its national budget.");
  showNotification("National budget updated.");
  renderAll();
}

/* =========================================================
   DIPLOMATIC ACTIONS
   ========================================================= */

function diplomaticAction(action) {
  if (!game) return;

  if (game.flags.opposition) {
    showNotification("You cannot conduct official diplomacy while in opposition.");
    return;
  }

  const target = $("diplomacyCountry")?.value;

  if (!target || target === game.countryCode) {
    showNotification("Select another country first.");
    return;
  }

  const relations = game.diplomacy.relations;
  const current = Number(relations[target] ?? 0);

  switch (action) {
    case "improve":
      relations[target] = clamp(current + 8, -100, 100);
      game.diplomacy.internationalStanding = clamp(
        game.diplomacy.internationalStanding + 1,
        0,
        100
      );
      addActivity(`You pursued diplomatic engagement with ${target}.`);
      break;

    case "trade":
      relations[target] = clamp(current + 4, -100, 100);
      game.economy.trade += 2;
      game.diplomacy.tradeAgreements.push(target);
      addActivity(`You pursued a trade agreement with ${target}.`);
      break;

    case "condemn":
      relations[target] = clamp(current - 7, -100, 100);
      game.politics.approval = clamp(game.politics.approval + 0.5, 0, 100);
      addActivity(`Your government publicly criticised the actions of ${target}.`);
      break;

    case "sanction":
      if (!game.diplomacy.sanctions.includes(target)) {
        relations[target] = clamp(current - 15, -100, 100);
        game.diplomacy.sanctions.push(target);
        game.economy.trade -= 1;
        addActivity(`Your government imposed sanctions on ${target}.`);
      } else {
        showNotification("You have already sanctioned this country.");
        return;
      }
      break;

    default:
      return;
  }

  renderAll();
}

/* =========================================================
   EVENTS AND SCENARIOS
   ========================================================= */

function generateRandomEvent() {
  if (!Array.isArray(EVENT_TEMPLATES) || EVENT_TEMPLATES.length === 0) {
    return;
  }

  if (Math.random() > 0.28) return;

  const template = choose(EVENT_TEMPLATES);

  pendingEvent = {
    title: template.title || "National development",
    description: template.description || "A new situation requires your government's attention.",
    choices: Array.isArray(template.choices) && template.choices.length
      ? template.choices
      : [
          {
            label: "Respond cautiously",
            effects: { approval: 1, stability: 1 }
          },
          {
            label: "Take decisive action",
            effects: { approval: -1, stability: 2 }
          }
        ]
  };

  game.events.unshift({
    title: pendingEvent.title,
    description: pendingEvent.description,
    date: getDateString(),
    resolved: false
  });

  addActivity(`New national event: ${pendingEvent.title}.`);
  switchTab("events");
  renderEvents();
}

function resolveEvent(choiceIndex) {
  if (!pendingEvent || !game) return;

  const choice = pendingEvent.choices[choiceIndex];
  if (!choice) return;

  const effects = choice.effects || {};

  game.politics.approval = clamp(
    game.politics.approval + Number(effects.approval || 0),
    0,
    100
  );

  game.politics.stability = clamp(
    game.politics.stability + Number(effects.stability || 0),
    0,
    100
  );

  game.economy.gdp *= 1 + Number(effects.gdp || 0) / 100;
  game.economy.inflation = clamp(
    game.economy.inflation + Number(effects.inflation || 0),
    -1,
    40
  );

  game.economy.treasury += Number(effects.treasury || 0);
  game.economy.debt = clamp(
    game.economy.debt + Number(effects.debt || 0),
    0,
    300
  );

  if (effects.trade) {
    game.economy.trade += Number(effects.trade);
  }

  if (effects.internationalStanding) {
    game.diplomacy.internationalStanding = clamp(
      game.diplomacy.internationalStanding +
      Number(effects.internationalStanding),
      0,
      100
    );
  }

  const event = game.events.find((item) =>
    item.title === pendingEvent.title && !item.resolved
  );

  if (event) {
    event.resolved = true;
    event.choice = choice.label || "Decision made";
  }

  addActivity(`Decision taken: ${choice.label || "Response"}.`);

  pendingEvent = null;
  renderAll();
}

/* =========================================================
   MINISTERS AND GOVERNMENT
   ========================================================= */

function dismissMinister(index) {
  if (!game || game.flags.opposition) return;

  if (!confirm("Dismiss this minister?")) return;

  const minister = game.government.ministers[index];
  if (!minister) return;

  game.government.ministers.splice(index, 1);

  game.politics.approval = clamp(
    game.politics.approval - 0.5,
    0,
    100
  );

  addActivity(`${minister.name || "A minister"} was dismissed from the cabinet.`);
  renderGovernment();
}

function appointMinister() {
  if (!game || game.flags.opposition) return;

  const name = prompt("Enter the new minister's name:");
  if (!name || !name.trim()) return;

  if (game.government.ministers.length >= 8) {
    showNotification("Your cabinet is full.");
    return;
  }

  const existingRoles = game.government.ministers.map((minister) => minister.role);
  const availableRole = (MINISTER_ROLES || []).find(
    (role) => !existingRoles.includes(role)
  );

  game.government.ministers.push({
    name: name.trim(),
    role: availableRole || "Minister without portfolio",
    competence: Math.round(random(45, 85)),
    loyalty: Math.round(random(45, 90))
  });

  addActivity(`${name.trim()} was appointed to the cabinet.`);
  renderGovernment();
}

/* =========================================================
   ADVISER — LOCAL FALLBACK AND OPTIONAL AI BACKEND
   ========================================================= */

function addChatMessage(sender, message) {
  const container = $("chatMessages");
  if (!container) return;

  const element = document.createElement("div");
  element.className = sender === "user" ? "chat-message user" : "chat-message assistant";

  const label = document.createElement("strong");
  label.textContent = sender === "user" ? "You" : "WORLDSTATE Adviser";

  const content = document.createElement("p");
  content.textContent = message;

  element.append(label, content);
  container.appendChild(element);
  container.scrollTop = container.scrollHeight;
}

async function sendAdvisorMessage() {
  if (!game) return;

  const input = $("chatInput");
  const message = input?.value.trim();

  if (!message) return;

  input.value = "";
  addChatMessage("user", message);

  const status = $("aiStatus");
  if (status) status.textContent = "Thinking...";

  let answer;

  try {
    answer = await requestAIAdvice(message);
  } catch (error) {
    console.warn("External adviser unavailable:", error);
    answer = localAdvisor(message);
  }

  addChatMessage("assistant", answer);

  if (status) {
    status.textContent = "Local adviser active";
  }
}

async function requestAIAdvice(message) {
  const response = await fetch(AI_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      country: game.countryName,
      date: getDateString(),
      economy: game.economy,
      politics: game.politics,
      diplomacy: game.diplomacy,
      government: game.government
    })
  });

  if (!response.ok) {
    throw new Error("AI endpoint unavailable.");
  }

  const data = await response.json();

  if (!data.reply || typeof data.reply !== "string") {
    throw new Error("Invalid AI response.");
  }

  return data.reply;
}

function localAdvisor(message) {
  const q = message.toLowerCase();
  const e = game.economy;
  const p = game.politics;

  if (
    q.includes("inflation") ||
    q.includes("prices") ||
    q.includes("cost of living")
  ) {
    return `Your current inflation rate is ${number(e.inflation)}%. Consider a combination of responsible public spending, targeted support for vulnerable households, stronger supply chains and measures that improve productivity. Excessive spending can worsen inflation, while overly aggressive cuts can harm public services and employment.`;
  }

  if (
    q.includes("unemployment") ||
    q.includes("jobs") ||
    q.includes("employment")
  ) {
    return `Unemployment is currently ${number(e.unemployment)}%. Improving employment generally requires private-sector investment, relevant education and training, infrastructure and a predictable business environment. Your industry investment level is ${number(e.industry)} out of 100.`;
  }

  if (
    q.includes("debt") ||
    q.includes("deficit") ||
    q.includes("budget")
  ) {
    return `Your debt level is ${number(e.debt)}% of GDP, and your current budget balance is ${number(e.budgetBalance)}. Review spending priorities, tax capacity and the quality of public investment. Cutting productive investment simply to reduce short-term spending may weaken future growth.`;
  }

  if (
    q.includes("approval") ||
    q.includes("election") ||
    q.includes("popular")
  ) {
    return `Your current approval rating is ${number(p.approval)}%. Economic performance, inflation, employment, public services, political stability and public trust all influence your electoral position.`;
  }

  if (
    q.includes("sanction") ||
    q.includes("diplomacy") ||
    q.includes("foreign policy")
  ) {
    return `Your international standing is ${number(game.diplomacy.internationalStanding)} out of 100. Consider the diplomatic, economic and domestic consequences of each foreign-policy decision. Sanctions can impose costs on the target, but may also affect your trade, businesses and diplomatic relationships.`;
  }

  if (
    q.includes("military") ||
    q.includes("defence") ||
    q.includes("defense")
  ) {
    return `Your military readiness is ${number(game.military.readiness)} out of 100. Defence policy should be assessed alongside national security requirements, fiscal sustainability, diplomacy and the opportunity cost of military spending.`;
  }

  return `As your adviser, I recommend assessing this decision through five areas: economic impact, public approval, political stability, international relations and long-term consequences. Your current approval is ${number(p.approval)}%, economic growth is ${number(e.growth)}%, and stability is ${number(p.stability)}%. The local adviser is active; connect a secure AI backend to enable more detailed conversational analysis.`;
}

/* =========================================================
   ACTIVITY LOG AND NOTIFICATIONS
   ========================================================= */

function addActivity(message) {
  if (!game) return;

  game.activity.unshift({
    message,
    date: getDateString()
  });

  game.activity = game.activity.slice(0, 60);
}

function showNotification(message) {
  const element = $("notification");

  if (element) {
    element.textContent = message;
    element.classList.remove("hidden");

    clearTimeout(showNotification.timeout);

    showNotification.timeout = setTimeout(() => {
      element.classList.add("hidden");
    }, 3500);
  } else {
    console.info(message);
  }
}

function saveGameSilently() {
  try {
    if (game) localStorage.setItem(SAVE_KEY, JSON.stringify(game));
  } catch (error) {
    console.warn("Autosave failed:", error);
  }
}

/* =========================================================
   NAVIGATION
   ========================================================= */

function switchTab(tab) {
  if (!game) return;

  const allowed = [
    "overview",
    "government",
    "economy",
    "diplomacy",
    "events",
    "adviser"
  ];

  if (!allowed.includes(tab)) return;

  activeTab = tab;

  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.add("hidden");
  });

  $(`tab-${tab}`)?.classList.remove("hidden");

  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });

  renderCurrentTab();
}

function renderCurrentTab() {
  switch (activeTab) {
    case "overview":
      renderOverview();
      break;
    case "government":
      renderGovernment();
      break;
    case "economy":
      renderEconomy();
      break;
    case "diplomacy":
      renderDiplomacy();
      break;
    case "events":
      renderEvents();
      break;
    case "adviser":
      break;
  }
}

function handleDelegatedClicks(event) {
  const policyButton = event.target.closest("[data-policy]");
  if (policyButton) {
    applyPolicy(policyButton.dataset.policy);
    return;
  }

  const diplomacyButton = event.target.closest("[data-diplomacy]");
  if (diplomacyButton) {
    diplomaticAction(diplomacyButton.dataset.diplomacy);
    return;
  }

  const dismissButton = event.target.closest("[data-dismiss]");
  if (dismissButton) {
    dismissMinister(Number(dismissButton.dataset.dismiss));
    return;
  }

  const appointButton = event.target.closest("#appointMinister");
  if (appointButton) {
    appointMinister();
    return;
  }

  const eventChoice = event.target.closest("[data-event-choice]");
  if (eventChoice) {
    resolveEvent(Number(eventChoice.dataset.eventChoice));
    return;
  }

  const goto = event.target.closest("[data-goto]");
  if (goto) {
    switchTab(goto.dataset.goto);
  }
}

/* =========================================================
   RENDERING — ALL GAME SCREENS
   ========================================================= */

function renderAll() {
  if (!game) return;

  renderHeader();
  renderMetrics();
  renderOverview();
  renderGovernment();
  renderEconomy();
  renderDiplomacy();
  renderEvents();
  renderCurrentTab();
}

function renderHeader() {
  if ($("worldDate")) $("worldDate").textContent = getDateString();
  if ($("dateHeading")) $("dateHeading").textContent = getDateString();

  if ($("countryHeading")) {
    $("countryHeading").textContent =
      `${COUNTRIES[game.countryCode]?.flag || ""} ${game.countryName}`;
  }

  if ($("leaderHeading")) {
    $("leaderHeading").textContent =
      `${game.leader} — ${game.role}`;
  }
}

function renderMetrics() {
  const e = game.economy;
  const p = game.politics;

  setText("metricGDP", number(e.gdp, 2));
  setText("metricInflation", `${number(e.inflation)}%`);
  setText("metricUnemployment", `${number(e.unemployment)}%`);
  setText("metricApproval", `${number(p.approval)}%`);
  setText("metricDebt", `${number(e.debt)}%`);
  setText("metricBalance", number(e.budgetBalance, 2));
  setText("metricTreasury", number(e.treasury, 2));
  setText("metricTrade", number(e.trade, 1));
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

/* =========================================================
   OVERVIEW TAB
   ========================================================= */

function renderOverview() {
  if (!game) return;

  const e = game.economy;
  const p = game.politics;

  setHTML("nationalSituation", `
    <p><strong>Economic growth:</strong> ${number(e.growth)}%</p>
    <p><strong>Political stability:</strong> ${number(p.stability)}/100</p>
    <p><strong>Public trust:</strong> ${number(p.publicTrust)}/100</p>
    <p><strong>Protest level:</strong> ${number(p.protests)}/100</p>
    <p><strong>Government:</strong> ${escapeHTML(p.governmentStatus)}</p>
  `);

  setHTML("governmentSummary", `
    <p><strong>Leader:</strong> ${escapeHTML(game.leader)}</p>
    <p><strong>Party:</strong> ${escapeHTML(game.party)}</p>
    <p><strong>Political position:</strong> ${escapeHTML(game.role)}</p>
    <p><strong>Parliamentary support:</strong> ${number(p.parliament)}%</p>
  `);

  const latest = game.activity.slice(0, 5);

  setHTML("latestDevelopments", latest.length
    ? latest.map((item) => `
        <div class="activity-item">
          <small>${escapeHTML(item.date || "")}</small>
          <p>${escapeHTML(item.message || item)}</p>
        </div>
      `).join("")
    : "<p>No recent developments.</p>"
  );

  setHTML("activityLog", game.activity.slice(0, 20).map((item) => `
    <div class="activity-item">
      <small>${escapeHTML(item.date || "")}</small>
      <p>${escapeHTML(item.message || item)}</p>
    </div>
  `).join(""));

  setHTML("politicalSituation", `
    <p>Approval: ${number(p.approval)}%</p>
    <p>Stability: ${number(p.stability)}/100</p>
    <p>Opposition strength: ${number(p.oppositionStrength)}/100</p>
    <p>Corruption: ${number(p.corruption)}/100</p>
  `);

  setHTML("electionCalendar", `
    <p><strong>Next general election:</strong>
      ${Math.max(0, p.electionCycle - (game.monthNumber - p.lastElection))} months remaining
    </p>
    <p><strong>Status:</strong> ${escapeHTML(p.governmentStatus)}</p>
    ${p.electionResults.slice(-3).map((result) => `
      <p>${escapeHTML(result.type)} — ${escapeHTML(result.year)}: ${escapeHTML(result.result)}% support</p>
    `).join("")}
  `);
}

/* =========================================================
   GOVERNMENT TAB
   ========================================================= */

function renderGovernment() {
  if (!game) return;

  const ministers = game.government.ministers || [];

  setHTML("ministerList", ministers.map((minister, index) => `
    <div class="minister">
      <strong>${escapeHTML(minister.role || "Minister")}</strong>
      <span>${escapeHTML(minister.name || "Unnamed")}</span>
      <div class="status-row">
        <span>Competence</span>
        <strong>${number(minister.competence, 0)}</strong>
      </div>
      <div class="status-row">
        <span>Loyalty</span>
        <strong>${number(minister.loyalty, 0)}</strong>
      </div>
      ${game.flags.opposition ? "" : `
        <button class="danger-btn" data-dismiss="${index}">Dismiss</button>
      `}
    </div>
  `).join("") + (
    !game.flags.opposition && ministers.length < 8
      ? `<button class="secondary-btn" id="appointMinister">APPOINT MINISTER</button>`
      : ""
  ));

  setHTML("parliamentInfo", `
    <p><strong>Parliamentary support:</strong> ${number(game.politics.parliament)}%</p>
    <p><strong>Opposition strength:</strong> ${number(game.politics.oppositionStrength)}%</p>
    <p><strong>Government status:</strong> ${escapeHTML(game.politics.governmentStatus)}</p>
  `);
}

/* =========================================================
   ECONOMY TAB
   ========================================================= */

function renderEconomy() {
  if (!game) return;

  const e = game.economy;

  setHTML("economicOutlook", `
    <p><strong>GDP:</strong> ${number(e.gdp, 2)}</p>
    <p><strong>Growth:</strong> ${number(e.growth)}%</p>
    <p><strong>Inflation:</strong> ${number(e.inflation)}%</p>
    <p><strong>Unemployment:</strong> ${number(e.unemployment)}%</p>
    <p><strong>Debt:</strong> ${number(e.debt)}%</p>
    <p><strong>Public services:</strong> ${number(e.publicServices)}/100</p>
    <p><strong>Infrastructure:</strong> ${number(e.infrastructure)}/100</p>
    <p><strong>Industry:</strong> ${number(e.industry)}/100</p>
  `);

  const sectors = [
    ["Infrastructure", e.infrastructure],
    ["Industry", e.industry],
    ["Education", e.education],
    ["Healthcare", e.healthcare],
    ["Public services", e.publicServices]
  ];

  setHTML("sectorList", sectors.map(([name, value]) => `
    <div class="sector-item">
      <div class="status-row">
        <span>${name}</span>
        <strong>${number(value)}/100</strong>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${clamp(value, 0, 100)}%"></div>
      </div>
    </div>
  `).join(""));

  renderBudgetControls();
}

function renderBudgetControls() {
  const container = $("budgetControls");
  if (!container) return;

  const labels = {
    defence: "Defence",
    healthcare: "Healthcare",
    education: "Education",
    infrastructure: "Infrastructure",
    welfare: "Welfare",
    industry: "Industry",
    reserve: "Reserve"
  };

  container.innerHTML = Object.entries(game.government.budget).map(
    ([key, value]) => `
      <label class="budget-control">
        <span>${labels[key] || key}</span>
        <strong id="budget-value-${key}">${number(value, 0)}%</strong>
        <input
          type="range"
          min="0"
          max="50"
          step="1"
          id="budget-${key}"
          value="${clamp(value, 0, 50)}"
          ${game.flags.opposition ? "disabled" : ""}
        >
      </label>
    `
  ).join("");

  Object.keys(game.government.budget).forEach((key) => {
    const input = $(`budget-${key}`);
    input?.addEventListener("input", () => {
      setText(`budget-value-${key}`, `${input.value}%`);
    });
  });
}

/* =========================================================
   DIPLOMACY TAB
   ========================================================= */

function renderDiplomacy() {
  if (!game) return;

  const select = $("diplomacyCountry");

  if (select) {
    const previous = select.value;

    select.innerHTML = countryNames
      .filter((code) => code !== game.countryCode)
      .map((code) => `
        <option value="${escapeHTML(code)}">
          ${escapeHTML(COUNTRIES[code].flag || "")}
          ${escapeHTML(COUNTRIES[code].name || code)}
        </option>
      `).join("");

    if (previous && previous !== game.countryCode) {
      select.value = previous;
    }
  }

  const relations = game.diplomacy.relations;

  setHTML("diplomacyList", Object.entries(relations).map(([code, value]) => {
    const name = COUNTRIES[code]?.name || code;
    const relation = Number(value);

    let status = "Neutral";
    if (relation >= 50) status = "Strong relations";
    else if (relation >= 20) status = "Friendly";
    else if (relation <= -50) status = "Hostile";
    else if (relation <= -20) status = "Strained";

    return `
      <div class="diplomacy-item">
        <strong>${escapeHTML(name)}</strong>
        <span>${escapeHTML(status)}</span>
        <span>Relationship: ${number(relation)}/100</span>
      </div>
    `;
  }).join("") || "<p>No diplomatic relationships recorded.</p>");

  setText(
    "internationalStanding",
    `${number(game.diplomacy.internationalStanding)}/100`
  );

  setHTML("sanctionsList", game.diplomacy.sanctions.length
    ? game.diplomacy.sanctions.map((code) => `
        <p>${escapeHTML(COUNTRIES[code]?.name || code)}</p>
      `).join("")
    : "<p>No active sanctions imposed by your government.</p>"
  );
}

/* =========================================================
   EVENTS TAB
   ========================================================= */

function renderEvents() {
  if (!game) return;

  const feed = $("eventFeed");
  if (!feed) return;

  let html = "";

  if (pendingEvent) {
    html += `
      <div class="panel event-panel">
        <h3>${escapeHTML(pendingEvent.title)}</h3>
        <p>${escapeHTML(pendingEvent.description)}</p>
        <h4>Choose your response</h4>
        <div class="event-choices">
          ${pendingEvent.choices.map((choice, index) => `
            <button
              class="secondary-btn"
              data-event-choice="${index}"
            >
              ${escapeHTML(choice.label || `Option ${index + 1}`)}
            </button>
          `).join("")}
        </div>
      </div>
    `;
  }

  html += game.events.map((event) => `
    <div class="event-item">
      <small>${escapeHTML(event.date || "")}</small>
      <h4>${escapeHTML(event.title)}</h4>
      <p>${escapeHTML(event.description)}</p>
      <p><strong>Status:</strong> ${event.resolved ? "Resolved" : "Awaiting decision"}</p>
      ${event.choice ? `<p><strong>Decision:</strong> ${escapeHTML(event.choice)}</p>` : ""}
    </div>
  `).join("");

  feed.innerHTML = html || "<p>No major events have occurred yet.</p>";
}

/* =========================================================
   START THE APPLICATION
   ========================================================= */

document.addEventListener("DOMContentLoaded", initialise);

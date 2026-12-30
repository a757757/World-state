
import {
  auth,
  db,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  collection,
  doc,
  getDocs,
  setDoc,
  query,
  where,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from "./firebase.js?v=20261230-1";

import {
  COUNTRIES,
  START_YEAR,
  POLICY_DATA,
  MINISTER_ROLES,
  INITIAL_MINISTERS
} from "./data.js";

import {
  initialiseMap,
  updateMapGameState
} from "./map.js";

const root = document.getElementById("app");
const MATCHES = collection(db, "matches");
const MAX_PLAYERS = Object.keys(COUNTRIES).length;

let currentUser = null;
let matchId = null;
let matchData = null;
let unsubscribeMatch = null;
let selectedTab = "overview";
let busy = false;
let mapInitialised = false;
let registering = false;

const $ = id => document.getElementById(id);
const clone = value => JSON.parse(JSON.stringify(value));

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

const n = (value, digits = 1) =>
  Number(value || 0).toFixed(digits);

function notify(message, error = false) {
  let toast = $("toast");

  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.className = error ? "toast error" : "toast";

  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.remove(), 3500);
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll("button").forEach(button => {
    if (button.dataset.noBusy !== "true") {
      button.disabled = value;
    }
  });
}

function makeCountry(code) {
  const source = COUNTRIES[code];

  return {
    code,
    name: source.name,
    flag: source.flag,

    economy: {
      gdp: source.gdp,
      growth: 0,
      treasury: source.treasury,
      inflation: source.inflation,
      unemployment: source.unemployment,
      debt: source.debt,
      trade: source.trade
    },

    politics: {
      approval: source.approval,
      stability: source.stability,
      parliament: source.parliament,
      electionMonths: source.electionCycle
    },

    development: {
      education: 50,
      healthcare: 50,
      infrastructure: 50,
      industry: 50
    },

    budget: {
      defence: 15,
      education: 12,
      healthcare: 12,
      infrastructure: 12,
      industry: 12,
      reserve: 37
    },

    government: {
      ministers: clone(INITIAL_MINISTERS),
      reforms: []
    },

    diplomacy: {
      standing: 50,
      relations: clone(source.relations || {}),
      agreements: []
    },

    defence: {
      budget: 15,
      readiness: 50,
      morale: 65,
      leadership: 60,
      manpower: 100,
      conscription: 0
    },

    wars: [],
    activity: [{
      message: "The government has taken office.",
      date: `${START_YEAR}-01`
    }]
  };
}

function makeInitialMatch() {
  const countries = {};

  for (const code of Object.keys(COUNTRIES)) {
    countries[code] = makeCountry(code);
  }

  return {
    status: "open",
    host: currentUser.uid,
    year: START_YEAR,
    month: 1,
    players: {
      [currentUser.uid]: {
        displayName: currentUser.displayName ||
          currentUser.email?.split("@")[0] || "Player",
        country: null,
        joinedAt: Date.now()
      }
    },
    ownership: {},
    countries,
    events: [],
    conflicts: [],
    history: [{
      message: "A new world simulation has begun.",
      date: `${START_YEAR}-01`
    }],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
}

async function joinGame() {
  const snapshot = await getDocs(
    query(
      MATCHES,
      where("status", "==", "open"),
      limit(10)
    )
  );

  for (const matchDocument of snapshot.docs) {
    const result = await runTransaction(db, async transaction => {
      const reference = doc(db, "matches", matchDocument.id);
      const fresh = await transaction.get(reference);

      if (!fresh.exists()) return false;

      const data = fresh.data();

      if (data.status !== "open") return false;

      if (data.players?.[currentUser.uid]) return true;

      if (Object.keys(data.players || {}).length >= MAX_PLAYERS) {
        return false;
      }

      transaction.update(reference, {
        [`players.${currentUser.uid}`]: {
          displayName: currentUser.displayName ||
            currentUser.email?.split("@")[0] || "Player",
          country: null,
          joinedAt: Date.now()
        },
        updatedAt: serverTimestamp()
      });

      return true;
    });

    if (result) {
      return { matchId: matchDocument.id };
    }
  }

  const reference = doc(MATCHES);
  await setDoc(reference, makeInitialMatch());

  return { matchId: reference.id };
}

async function chooseCountry(code) {
  if (!COUNTRIES[code]) throw new Error("Invalid country.");

  const reference = doc(db, "matches", matchId);

  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference);

    if (!snapshot.exists()) throw new Error("World not found.");

    const data = snapshot.data();

    if (!data.players?.[currentUser.uid]) {
      throw new Error("You are not a member of this world.");
    }

    const existing = data.ownership?.[code];

    if (existing && existing !== currentUser.uid) {
      throw new Error("This country has already been selected.");
    }

    const previous = data.players[currentUser.uid].country;

    if (previous && previous !== code) {
      throw new Error("You have already selected a country.");
    }

    transaction.update(reference, {
      [`players.${currentUser.uid}.country`]: code,
      [`ownership.${code}`]: currentUser.uid,
      updatedAt: serverTimestamp()
    });
  });
}

function observeMatch(id, callback, errorCallback) {
  return onSnapshot(
    doc(db, "matches", id),
    snapshot => callback(snapshot.exists() ? {
      id: snapshot.id,
      ...snapshot.data()
    } : null),
    errorCallback
  );
}

function getMyCountryCode(data = matchData) {
  return data?.players?.[currentUser.uid]?.country || null;
}

function getMyCountry(data = matchData) {
  const code = getMyCountryCode(data);
  return code ? data?.countries?.[code] : null;
}

async function performAction(action, value) {
  const reference = doc(db, "matches", matchId);

  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference);

    if (!snapshot.exists()) throw new Error("World not found.");

    const world = snapshot.data();
    const code = world.players?.[currentUser.uid]?.country;

    if (!code) throw new Error("Choose a country first.");

    const country = world.countries[code];

    if (!country) throw new Error("Country data is unavailable.");

    const addActivity = message => {
      country.activity.unshift({
        message,
        date: `${world.year}-${String(world.month).padStart(2, "0")}`
      });

      country.activity = country.activity.slice(0, 30);
    };

    if (action === "budget") {
      const total = Object.values(value).reduce(
        (sum, amount) => sum + Number(amount || 0), 0
      );

      if (total > 100 || total < 0) {
        throw new Error("Budget allocations must total no more than 100%.");
      }

      for (const [key, amount] of Object.entries(value)) {
        if (!Number.isFinite(amount) || amount < 0 || amount > 100) {
          throw new Error("Invalid budget allocation.");
        }
      }

      country.budget = value;
      country.defence.budget = value.defence;
      addActivity("The government revised its national budget.");
    }

    else if (action === "policy") {
      const policy = POLICY_DATA[value];

      if (!policy) throw new Error("Unknown policy.");

      if (country.economy.treasury < policy.cost) {
        throw new Error("Insufficient treasury funds.");
      }

      if (country.government.reforms.some(item => item.id === value)) {
        throw new Error("This policy has already been introduced.");
      }

      country.economy.treasury -= policy.cost;

      country.government.reforms.push({
        id: value,
        name: policy.name,
        remaining: policy.duration,
        effects: policy.effects,
        growth: policy.growth,
        approval: policy.approval
      });

      addActivity(`Introduced ${policy.name}.`);
    }

    else if (action === "minister") {
      const { role, name, competence } = value;

      if (!MINISTER_ROLES.includes(role)) {
        throw new Error("Invalid ministry.");
      }

      if (!name || name.trim().length < 2) {
        throw new Error("Enter a valid minister name.");
      }

      const minister = {
        role,
        name: name.trim().slice(0, 50),
        competence: Math.max(20, Math.min(100, Number(competence))),
        loyalty: 70
      };

      const index = country.government.ministers.findIndex(
        item => item.role === role
      );

      if (index >= 0) {
        country.government.ministers[index] = minister;
      } else {
        country.government.ministers.push(minister);
      }

      addActivity(`${minister.name} was appointed Minister of ${role}.`);
    }

    else if (action === "diplomacy") {
      const { target, type } = value;

      if (!COUNTRIES[target] || target === code) {
        throw new Error("Invalid diplomatic target.");
      }

      const targetCountry = world.countries[target];

      if (!targetCountry) throw new Error("Target country unavailable.");

      const old = Number(country.diplomacy.relations[target] ?? 0);

      if (type === "improve") {
        country.diplomacy.relations[target] = Math.min(100, old + 5);
        targetCountry.diplomacy.relations[code] = Math.min(
          100,
          Number(targetCountry.diplomacy.relations[code] || 0) + 2
        );
        addActivity(`Diplomatic relations with ${targetCountry.name} improved.`);
      }

      else if (type === "trade") {
        country.diplomacy.agreements.push({
          type: "Trade proposal",
          partner: targetCountry.name,
          status: "Proposed"
        });

        addActivity(`A trade agreement was proposed to ${targetCountry.name}.`);
      }

      else if (type === "condemn") {
        country.diplomacy.relations[target] = Math.max(-100, old - 8);
        country.diplomacy.standing = Math.max(
          0,
          country.diplomacy.standing - 1
        );
        addActivity(`The government publicly condemned ${targetCountry.name}.`);
      }

      else {
        throw new Error("Unknown diplomatic action.");
      }
    }

    else if (action === "defence") {
      const amount = Number(value);

      if (!Number.isFinite(amount) || amount < 5 || amount > 45) {
        throw new Error("Defence allocation must be between 5% and 45%.");
      }

      country.defence.budget = amount;
      country.budget.defence = amount;
      addActivity("Defence budget allocation updated.");
    }

    else if (action === "conscription") {
      const level = Number(value);

      if (![0, 1, 2].includes(level)) {
        throw new Error("Invalid national service policy.");
      }

      country.defence.conscription = level;
      addActivity("National service policy changed.");
    }

    else if (action === "conflict") {
      const { target, objective, type } = value;

      if (!world.countries[target] || target === code) {
        throw new Error("Invalid target.");
      }

      if (!["limited", "conquest"].includes(type)) {
        throw new Error("Invalid conflict objective.");
      }

      if (country.wars.some(war => war.target === target && war.status === "active")) {
        throw new Error("There is already an active conflict with this country.");
      }

      const conflict = {
        id: `${Date.now()}-${code}`,
        attacker: code,
        target,
        objective: String(objective || "Political objective").slice(0, 120),
        type,
        score: 0,
        exhaustion: 0,
        status: "active",
        started: `${world.year}-${world.month}`
      };

      country.wars.push(conflict);
      world.conflicts.push(conflict);

      addActivity(`A political conflict was declared involving ${world.countries[target].name}.`);
    }

    else if (action === "resolveConflict") {
      const { conflictId, resolution } = value;

      const conflict = country.wars.find(item => item.id === conflictId);

      if (!conflict || conflict.status !== "awaiting_decision") {
        throw new Error("No conflict is awaiting a decision.");
      }

      if (!["withdraw", "annex", "ceasefire"].includes(resolution)) {
        throw new Error("Invalid resolution.");
      }

      if (resolution === "annex") {
        if (conflict.type !== "conquest") {
          throw new Error("This conflict does not permit annexation.");
        }

        const targetOwner = world.ownership?.[conflict.target];

        if (targetOwner) {
          delete world.players[targetOwner].country;
        }

        world.ownership[conflict.target] = currentUser.uid;
        country.activity.unshift({
          message: `Territorial ownership changed following the simulated conflict with ${world.countries[conflict.target].name}.`,
          date: `${world.year}-${world.month}`
        });
      }

      conflict.status = resolution === "annex" ? "annexed" : "ended";
      conflict.resolution = resolution;

      addActivity(`Conflict with ${world.countries[conflict.target].name} ended: ${resolution}.`);
    }

    else {
      throw new Error("Unknown government action.");
    }

    transaction.update(reference, {
      countries: world.countries,
      players: world.players,
      ownership: world.ownership,
      conflicts: world.conflicts,
      updatedAt: serverTimestamp()
    });
  });
}

async function advanceMonth() {
  const reference = doc(db, "matches", matchId);

  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference);

    if (!snapshot.exists()) throw new Error("World not found.");

    const world = snapshot.data();

    if (world.host !== currentUser.uid) {
      throw new Error("Only the world host can advance the month.");
    }

    if (world.month >= 12) {
      world.month = 1;
      world.year += 1;
    } else {
      world.month += 1;
    }

    for (const country of Object.values(world.countries)) {
      const economy = country.economy;
      const politics = country.politics;
      const budget = country.budget;
      const development = country.development;

      const financeMinister = country.government.ministers.find(
        item => item.role === "Finance"
      );

      const industryMinister = country.government.ministers.find(
        item => item.role === "Industry"
      );

      const competence = Number(financeMinister?.competence || 60);
      const industrialCompetence = Number(industryMinister?.competence || 60);

      const investment =
        (budget.education + budget.healthcare +
          budget.infrastructure + budget.industry) / 100;

      economy.growth =
        0.15 +
        investment * 0.45 +
        (industrialCompetence - 60) * 0.003 -
        Math.max(0, economy.inflation - 5) * 0.025;

      economy.gdp = Math.max(
        0.001,
        economy.gdp * (1 + economy.growth / 100)
      );

      economy.inflation = Math.max(
        0,
        economy.inflation +
        (budget.defence > 30 ? 0.08 : -0.015) +
        (economy.debt > 120 ? 0.025 : 0)
      );

      economy.unemployment = Math.max(
        0.1,
        economy.unemployment -
        (development.industry / 100) * 0.08 -
        (development.infrastructure / 100) * 0.04
      );

      const income = economy.gdp * 0.025;
      const spending = economy.gdp * investment * 0.018;

      economy.treasury += income - spending;

      economy.debt = Math.max(
        0,
        economy.debt + (spending > income ? 0.25 : -0.1)
      );

      economy.trade = Math.max(
        0,
        Math.min(100, economy.trade + economy.growth * 0.1)
      );

      for (const key of Object.keys(development)) {
        const allocation = Number(budget[key] || 0);
        development[key] = Math.min(
          100,
          development[key] + allocation * 0.008
        );
      }

      const reforms = country.government.reforms || [];

      for (const reform of reforms) {
        if (reform.remaining > 0) {
          reform.remaining--;

          for (const [key, effect] of Object.entries(reform.effects || {})) {
            if (key === "unemployment") {
              economy.unemployment = Math.max(0, economy.unemployment + effect / 12);
            } else if (development[key] !== undefined) {
              development[key] = Math.min(
                100,
                development[key] + effect / 12
              );
            }
          }

          economy.growth += Number(reform.growth || 0) / 12;
          politics.approval += Number(reform.approval || 0) / 12;
        }
      }

      country.government.reforms = reforms.filter(
        reform => reform.remaining > 0
      );

      const defenceMinister = country.government.ministers.find(
        item => item.role === "Defence"
      );

      country.defence.leadership = Math.max(
        0,
        Math.min(100, Number(defenceMinister?.competence || 60))
      );

      country.defence.readiness = Math.max(
        0,
        Math.min(100,
          country.defence.readiness +
          (country.defence.budget - 15) * 0.08
        )
      );

      country.defence.manpower = 100 + country.defence.conscription * 15;

      politics.approval = Math.max(
        0,
        Math.min(100,
          politics.approval +
          (economy.growth > 0.3 ? 0.2 : -0.2) -
          Math.max(0, economy.inflation - 5) * 0.04
        )
      );

      politics.stability = Math.max(
        0,
        Math.min(100,
          politics.stability +
          (politics.approval - 50) * 0.015 -
          Math.max(0, economy.unemployment - 10) * 0.02
        )
      );

      politics.electionMonths--;

      if (politics.electionMonths <= 0) {
        politics.electionMonths = 48;
        politics.parliament = Math.max(
          10,
          Math.min(95, politics.approval + Math.random() * 10 - 5)
        );

        politics.approval = Math.max(
          0,
          Math.min(100, politics.approval + (politics.parliament - 50) * 0.08)
        );

        country.activity.unshift({
          message: "A national election was held and parliamentary support was recalculated.",
          date: `${world.year}-${String(world.month).padStart(2, "0")}`
        });
      }

      country.activity.unshift({
        message: `Monthly economic and political simulation completed. Growth: ${n(economy.growth)}%.`,
        date: `${world.year}-${String(world.month).padStart(2, "0")}`
      });

      country.activity = country.activity.slice(0, 30);
    }

    // Abstract conflict progression: political pressure and national capacity,
    // not tactical or operational military instructions.
    for (const conflict of world.conflicts || []) {
      if (conflict.status !== "active") continue;

      const attacker = world.countries[conflict.attacker];
      const defender = world.countries[conflict.target];

      if (!attacker || !defender) continue;

      const attackerCapacity =
        attacker.defence.readiness * 0.25 +
        attacker.defence.morale * 0.2 +
        attacker.defence.leadership * 0.15 +
        attacker.politics.stability * 0.2 +
        attacker.economy.gdp * 0.2;

      const defenderCapacity =
        defender.defence.readiness * 0.25 +
        defender.defence.morale * 0.2 +
        defender.defence.leadership * 0.15 +
        defender.politics.stability * 0.2 +
        defender.economy.gdp * 0.2;

      conflict.score += Math.max(
        -8,
        Math.min(8, (attackerCapacity - defenderCapacity) * 0.035)
      );

      conflict.exhaustion += 2;

      if (conflict.score >= 25) {
        conflict.status = "awaiting_decision";
        const localConflict = attacker.wars.find(
          item => item.id === conflict.id
        );

        if (localConflict) localConflict.status = "awaiting_decision";
      } else if (conflict.score <= -25 || conflict.exhaustion >= 30) {
        conflict.status = "ended";
        conflict.resolution = "stalemate";

        const localConflict = attacker.wars.find(
          item => item.id === conflict.id
        );

        if (localConflict) {
          localConflict.status = "ended";
          localConflict.resolution = "stalemate";
        }
      }
    }

    world.history.unshift({
      message: `The world advanced to ${world.month}/${world.year}.`,
      date: `${world.year}-${String(world.month).padStart(2, "0")}`
    });

    world.history = world.history.slice(0, 100);

    transaction.update(reference, {
      year: world.year,
      month: world.month,
      countries: world.countries,
      conflicts: world.conflicts,
      history: world.history,
      updatedAt: serverTimestamp()
    });
  });
}

function showAuth() {
  root.innerHTML = `
    <main class="auth-page">
      <div class="auth-card">
        <div class="brand">WORLD<span>STATE</span></div>
        <div class="eyebrow">GLOBAL MULTIPLAYER STRATEGY</div>
        <h1>Shape the world.</h1>
        <p class="muted">Govern a country. Compete with real players. Build an economic and diplomatic power.</p>

        <div class="auth-tabs">
          <button id="loginTab" class="active">SIGN IN</button>
          <button id="registerTab">CREATE ACCOUNT</button>
        </div>

        <form id="authForm">
          <label>Email address</label>
          <input id="email" type="email" required autocomplete="email" placeholder="you@example.com">
          <label>Password</label>
          <input id="password" type="password" required minlength="6" placeholder="At least 6 characters">
          <button id="authSubmit" class="primary full" type="submit">SIGN IN</button>
        </form>

        <p id="authError" class="error-text"></p>
        <p class="tiny muted">Accounts are secured through Firebase Authentication.</p>
      </div>
    </main>
  `;

  const loginTab = $("loginTab");
  const registerTab = $("registerTab");
  const form = $("authForm");
  const submit = $("authSubmit");

  function setMode(value) {
    registering = value;
    loginTab.classList.toggle("active", !value);
    registerTab.classList.toggle("active", value);
    submit.textContent = value ? "CREATE ACCOUNT" : "SIGN IN";
    $("password").autocomplete = value ? "new-password" : "current-password";
    $("authError").textContent = "";
  }

  loginTab.onclick = () => setMode(false);
  registerTab.onclick = () => setMode(true);

  form.onsubmit = async event => {
    event.preventDefault();

    submit.disabled = true;
    submit.textContent = "PLEASE WAIT...";

    try {
      const email = $("email").value.trim();
      const password = $("password").value;

      if (registering) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error) {
      $("authError").textContent =
        error.code === "auth/email-already-in-use"
          ? "An account already exists with this email."
          : error.code === "auth/invalid-credential"
            ? "Incorrect email or password."
            : error.message || "Authentication failed.";

      submit.disabled = false;
      submit.textContent = registering ? "CREATE ACCOUNT" : "SIGN IN";
    }
  };
}

function showLobby() {
  root.innerHTML = `
    <main class="lobby-page">
      <header class="lobby-header">
        <div class="brand">WORLD<span>STATE</span></div>
        <button id="logoutButton" class="secondary">SIGN OUT</button>
      </header>

      <section class="lobby-card">
        <div class="eyebrow">GLOBAL MULTIPLAYER</div>
        <h1>Your world awaits.</h1>
        <p class="muted">Join a shared simulation and take control of an available country.</p>

        <div class="lobby-stats">
          <div><strong>${MAX_PLAYERS}</strong><span>COUNTRIES</span></div>
          <div><strong>LIVE</strong><span>MULTIPLAYER</span></div>
          <div><strong>${START_YEAR}</strong><span>STARTING YEAR</span></div>
        </div>

        <button id="joinButton" class="primary full">FIND A WORLD & JOIN</button>
        <p id="lobbyStatus" class="muted"></p>
      </section>
    </main>
  `;

  $("logoutButton").onclick = () => signOut(auth);

  $("joinButton").onclick = async () => {
    const button = $("joinButton");
    button.disabled = true;
    button.textContent = "FINDING WORLD...";
    $("lobbyStatus").textContent = "Connecting to the multiplayer world...";

    try {
      const result = await joinGame();
      matchId = result.matchId;
      subscribeToMatch();
    } catch (error) {
      $("lobbyStatus").textContent = error.message || "Unable to join.";
      button.disabled = false;
      button.textContent = "TRY AGAIN";
    }
  };
}

function subscribeToMatch() {
  if (unsubscribeMatch) unsubscribeMatch();

  unsubscribeMatch = observeMatch(
    matchId,
    data => {
      if (!data) {
        notify("This world is no longer available.", true);
        showLobby();
        return;
      }

      matchData = data;
      renderGame();
    },
    error => notify(error.message || "Connection lost.", true)
  );
}

function showCountrySelection() {
  const owned = matchData.ownership || {};
  const available = Object.entries(COUNTRIES).filter(
    ([code]) => !owned[code]
  );

  root.innerHTML = `
    <main class="selection-page">
      <div class="brand">WORLD<span>STATE</span></div>
      <div class="eyebrow">CHOOSE YOUR NATION</div>
      <h1>Take your place on the world stage.</h1>
      <p class="muted">Each country can have one player. Your decisions affect the shared world.</p>

      <div class="selection-grid">
        ${available.map(([code, country]) => `
          <button class="country-choice" data-country="${code}">
            <span class="flag">${esc(country.flag)}</span>
            <span><strong>${esc(country.name)}</strong><small>${code}</small></span>
            <span class="choice-arrow">→</span>
          </button>
        `).join("")}
      </div>

      ${available.length ? "" : "<p>No countries are currently available in this world.</p>"}
      <button id="leaveButton" class="secondary">SIGN OUT</button>
    </main>
  `;

  root.querySelectorAll("[data-country]").forEach(button => {
    button.onclick = async () => {
      if (busy) return;

      setBusy(true);

      try {
        await chooseCountry(button.dataset.country);
        notify("Country selected.");
      } catch (error) {
        notify(error.message || "Country selection failed.", true);
      } finally {
        setBusy(false);
      }
    };
  });

  $("leaveButton").onclick = () => signOut(auth);
}

function metric(label, value) {
  return `<div class="metric"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
}

function panel(title, content, extra = "") {
  return `<article class="panel ${extra}"><h3>${esc(title)}</h3>${content}</article>`;
}

function stat(label, value) {
  return `<div class="stat-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
}

function bar(label, value) {
  const safe = Math.max(0, Math.min(100, Number(value) || 0));

  return `
    <div class="bar-row">
      <div><span>${esc(label)}</span><strong>${n(safe, 0)}%</strong></div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${safe}%"></div>
      </div>
    </div>
  `;
}

function activityHTML(country) {
  return (country.activity || []).slice(0, 12).map(item => `
    <div class="activity-row">
      <strong>${esc(item.message)}</strong>
      <small>${esc(item.date || "")}</small>
    </div>
  `).join("") || `<p class="muted">No recent national activity.</p>`;
}

function policyButton(id, name, cost) {
  return `
    <div class="policy-card">
      <strong>${esc(name)}</strong>
      <small>Cost: ${esc(cost)} treasury units</small>
      <button class="secondary" data-policy="${esc(id)}">INTRODUCE POLICY</button>
    </div>
  `;
}

function renderGame() {
  if (!getMyCountryCode()) {
    showCountrySelection();
    return;
  }

  const country = getMyCountry();
  if (!country) return;

  const date = new Date(matchData.year, matchData.month - 1)
    .toLocaleString("en", { month: "long" });

  root.innerHTML = `
    <header class="topbar">
      <div class="brand small">WORLD<span>STATE</span></div>

      <div class="top-country">
        <strong>${esc(country.flag)} ${esc(country.name)}</strong>
        <span>National government</span>
      </div>

      <div class="world-date">
        <small>WORLD DATE</small>
        <strong>${date} ${matchData.year}</strong>
      </div>

      <div class="top-actions">
        ${matchData.host === currentUser.uid
          ? `<button id="advanceButton" class="primary">ADVANCE MONTH →</button>`
          : `<span class="live-indicator">● LIVE WORLD</span>`}
        <button id="logoutButton" class="secondary">SIGN OUT</button>
      </div>
    </header>

    <nav class="navigation">
      ${[
        ["overview", "Overview"],
        ["economy", "Economy"],
        ["government", "Government"],
        ["diplomacy", "Diplomacy"],
        ["defence", "Defence"],
        ["conflicts", "Conflicts"],
        ["world", "World"]
      ].map(([id, name]) => `
        <button data-tab="${id}" class="${selectedTab === id ? "active" : ""}">${name}</button>
      `).join("")}
    </nav>

    <main class="main-content">
      <div class="metrics-grid">
        ${metric("GDP", n(country.economy.gdp, 3))}
        ${metric("TREASURY", n(country.economy.treasury))}
        ${metric("INFLATION", n(country.economy.inflation) + "%")}
        ${metric("UNEMPLOYMENT", n(country.economy.unemployment) + "%")}
        ${metric("APPROVAL", n(country.politics.approval) + "%")}
        ${metric("DEBT / GDP", n(country.economy.debt) + "%")}
      </div>

      <section id="gameContent"></section>

      <footer class="game-footer">
        <span>WORLDSTATE MULTIPLAYER</span>
        <span>Match ${esc(matchId.slice(0, 8))} · ${Object.keys(matchData.players || {}).length} players</span>
      </footer>
    </main>
  `;

  root.querySelectorAll("[data-tab]").forEach(button => {
    button.onclick = () => {
      selectedTab = button.dataset.tab;
      renderGame();
    };
  });

  $("logoutButton").onclick = () => signOut(auth);

  $("advanceButton")?.addEventListener("click", async () => {
    if (busy) return;

    setBusy(true);

    try {
      await advanceMonth();
      notify("The world has advanced one month.");
    } catch (error) {
      notify(error.message || "Unable to advance the simulation.", true);
    } finally {
      setBusy(false);
    }
  });

  renderTab(country);
}

function renderTab(country) {
  const content = $("gameContent");

  if (selectedTab === "overview") {
    content.innerHTML = `
      <div class="section-heading">
        <div><div class="eyebrow">NATIONAL ADMINISTRATION</div><h1>Government overview</h1></div>
        <span class="live-indicator">● LIVE</span>
      </div>

      <div class="dashboard-grid">
        ${panel("Economic performance", `
          <div class="big-number">${n(country.economy.growth)}%</div>
          <p>Current monthly growth estimate</p>
          ${stat("GDP", n(country.economy.gdp, 3))}
          ${stat("Inflation", n(country.economy.inflation) + "%")}
          ${stat("Unemployment", n(country.economy.unemployment) + "%")}
        `)}

        ${panel("Political situation", `
          ${bar("Public approval", country.politics.approval)}
          ${bar("Political stability", country.politics.stability)}
          ${bar("Parliamentary support", country.politics.parliament)}
        `)}

        ${panel("Defence situation", `
          ${bar("Readiness", country.defence.readiness)}
          ${bar("Military morale", country.defence.morale)}
          ${bar("Leadership", country.defence.leadership)}
          ${stat("Defence allocation", n(country.defence.budget) + "%")}
        `)}

        ${panel("National development",
          Object.entries(country.development).map(([key, value]) =>
            bar(key, value)
          ).join("")
        )}
      </div>

      ${panel("Latest national developments", activityHTML(country))}
    `;
  }

  if (selectedTab === "economy") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">NATIONAL FINANCES</div><h1>Economy and budget</h1></div></div>

      <div class="dashboard-grid">
        ${panel("Economic indicators", `
          ${stat("GDP index", n(country.economy.gdp, 3))}
          ${stat("Growth", n(country.economy.growth) + "%")}
          ${stat("Treasury", n(country.economy.treasury))}
          ${stat("Debt / GDP", n(country.economy.debt) + "%")}
          ${stat("Inflation", n(country.economy.inflation) + "%")}
          ${stat("Unemployment", n(country.economy.unemployment) + "%")}
        `)}

        ${panel("Development",
          Object.entries(country.development).map(([key, value]) =>
            bar(key, value)
          ).join("")
        )}

        ${panel("Government budget", `
          <p class="muted">Set national spending allocations. Total spending cannot exceed 100%.</p>
          <form id="budgetForm">
            ${["defence", "education", "healthcare", "infrastructure", "industry", "reserve"].map(key => `
              <label class="field-label">${key}
                <input type="number" min="0" max="100" step="1" name="${key}" value="${Number(country.budget[key] ?? 0)}">
              </label>
            `).join("")}
            <button class="primary" type="submit">APPLY BUDGET</button>
          </form>
        `, "wide")}

        ${panel("Economic reforms", `
          <div class="action-grid">
            ${Object.entries(POLICY_DATA).map(([id, policy]) =>
              policyButton(id, policy.name, policy.cost)
            ).join("")}
          </div>
        `, "wide")}
      </div>
    `;

    $("budgetForm").onsubmit = event => {
      event.preventDefault();

      const form = new FormData(event.currentTarget);
      const budget = Object.fromEntries(
        ["defence", "education", "healthcare", "infrastructure", "industry", "reserve"]
          .map(key => [key, Number(form.get(key))])
      );

      runAction("budget", budget);
    };

    content.querySelectorAll("[data-policy]").forEach(button => {
      button.onclick = () => runAction("policy", button.dataset.policy);
    });
  }

  if (selectedTab === "government") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">NATIONAL LEADERSHIP</div><h1>Government and cabinet</h1></div></div>

      <div class="dashboard-grid">
        ${panel("Cabinet ministers", country.government.ministers.map(minister => `
          <div class="minister-row">
            <div><strong>${esc(minister.role)}</strong><small>${esc(minister.name)}</small></div>
            <span>${n(minister.competence, 0)} competence</span>
          </div>
        `).join(""))}

        ${panel("Appoint or replace a minister", `
          <form id="ministerForm">
            <label class="field-label">Ministry
              <select name="role">
                ${MINISTER_ROLES.map(role => `<option>${esc(role)}</option>`).join("")}
              </select>
            </label>
            <label class="field-label">Minister's name
              <input name="name" maxlength="50" required placeholder="Enter a name">
            </label>
            <label class="field-label">Competence
              <input name="competence" type="number" min="20" max="100" value="70">
            </label>
            <button class="primary" type="submit">APPOINT MINISTER</button>
          </form>
        `)}

        ${panel("Parliament and stability", `
          ${bar("Parliamentary support", country.politics.parliament)}
          ${bar("Government approval", country.politics.approval)}
          ${bar("Political stability", country.politics.stability)}
          ${stat("Months until election", country.politics.electionMonths)}
        `)}
      </div>
    `;

    $("ministerForm").onsubmit = event => {
      event.preventDefault();

      const form = new FormData(event.currentTarget);

      runAction("minister", {
        role: form.get("role"),
        name: form.get("name"),
        competence: Number(form.get("competence"))
      });
    };
  }

  if (selectedTab === "diplomacy") {
    const foreign = Object.entries(COUNTRIES).filter(
      ([code]) => code !== country.code
    );

    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">INTERNATIONAL RELATIONS</div><h1>Diplomacy</h1></div></div>

      <div class="dashboard-grid">
        ${panel("International standing", `
          <div class="big-number">${n(country.diplomacy.standing, 0)}/100</div>
          <p>Your country's international reputation.</p>
        `)}

        ${panel("Diplomatic action", `
          <form id="diplomacyForm">
            <label class="field-label">Country
              <select name="target">
                ${foreign.map(([code, item]) =>
                  `<option value="${code}">${esc(item.flag)} ${esc(item.name)}</option>`
                ).join("")}
              </select>
            </label>
            <label class="field-label">Action
              <select name="type">
                <option value="improve">Improve relations</option>
                <option value="trade">Propose trade agreement</option>
                <option value="condemn">Publicly condemn</option>
              </select>
            </label>
            <button class="primary" type="submit">SUBMIT DIPLOMATIC ACTION</button>
          </form>
        `)}

        ${panel("Diplomatic agreements",
          (country.diplomacy.agreements || []).map(item => `
            <div class="list-row"><strong>${esc(item.type)}</strong><span>${esc(item.partner)} · ${esc(item.status || "")}</span></div>
          `).join("") || `<p class="muted">No active agreements.</p>`
        )}

        ${panel("Diplomatic relations",
          Object.entries(country.diplomacy.relations || {}).map(([code, score]) => `
            <div class="list-row">
              <strong>${esc(COUNTRIES[code]?.name || code)}</strong>
              <span>${n(score, 0)}</span>
            </div>
          `).join("") || `<p class="muted">No diplomatic relationships recorded.</p>`
        )}
      </div>
    `;

    $("diplomacyForm").onsubmit = event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);

      runAction("diplomacy", {
        target: form.get("target"),
        type: form.get("type")
      });
    };
  }

  if (selectedTab === "defence") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">NATIONAL SECURITY</div><h1>Defence and readiness</h1></div></div>

      <div class="dashboard-grid">
        ${panel("Defence capability", `
          ${bar("Readiness", country.defence.readiness)}
          ${bar("Morale", country.defence.morale)}
          ${bar("Leadership", country.defence.leadership)}
          ${stat("Manpower index", n(country.defence.manpower, 0))}
          ${stat("Defence allocation", n(country.defence.budget) + "%")}
        `)}

        ${panel("Defence leadership", `
          <strong>${esc(country.government.ministers.find(m => m.role === "Defence")?.name || "Not appointed")}</strong>
          <p class="muted">Ministerial competence contributes to the national readiness index.</p>
        `)}

        ${panel("Defence spending", `
          <form id="defenceForm">
            <label class="field-label">Defence allocation (%)
              <input name="amount" type="number" min="5" max="45" value="${n(country.defence.budget, 0)}">
            </label>
            <button class="primary" type="submit">UPDATE DEFENCE BUDGET</button>
          </form>
        `)}

        ${panel("National service", `
          <form id="conscriptionForm">
            <label class="field-label">Conscription policy
              <select name="level">
                <option value="0" ${country.defence.conscription === 0 ? "selected" : ""}>No conscription</option>
                <option value="1" ${country.defence.conscription === 1 ? "selected" : ""}>Limited conscription</option>
                <option value="2" ${country.defence.conscription === 2 ? "selected" : ""}>Broad conscription</option>
              </select>
            </label>
            <button class="primary" type="submit">IMPLEMENT POLICY</button>
          </form>
        `)}
      </div>
    `;

    $("defenceForm").onsubmit = event => {
      event.preventDefault();
      runAction("defence", Number(new FormData(event.currentTarget).get("amount")));
    };

    $("conscriptionForm").onsubmit = event => {
      event.preventDefault();
      runAction("conscription", Number(new FormData(event.currentTarget).get("level")));
    };
  }

  if (selectedTab === "conflicts") {
    const foreign = Object.entries(COUNTRIES).filter(
      ([code]) => code !== country.code
    );

    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">INTERNATIONAL CRISES</div><h1>Conflicts and objectives</h1></div></div>

      <div class="dashboard-grid">
        ${panel("Declare a political objective", `
          <form id="conflictForm">
            <label class="field-label">Country
              <select name="target">
                ${foreign.map(([code, item]) =>
                  `<option value="${code}">${esc(item.flag)} ${esc(item.name)}</option>`
                ).join("")}
              </select>
            </label>
            <label class="field-label">Objective
              <input name="objective" maxlength="120" required placeholder="Describe the political objective">
            </label>
            <label class="field-label">Resolution framework
              <select name="type">
                <option value="limited">Limited objective and withdrawal</option>
                <option value="conquest">Conquest and annexation</option>
              </select>
            </label>
            <button class="primary" type="submit">DECLARE OBJECTIVE</button>
          </form>
          <p class="muted">Conflict outcomes are abstract political simulations, not tactical military instructions.</p>
        `)}

        ${panel("Your conflicts",
          (country.wars || []).map(conflict => `
            <div class="list-row">
              <strong>${esc(COUNTRIES[conflict.target]?.name || conflict.target)}</strong>
              <span>${esc(conflict.status)} · ${esc(conflict.objective)}</span>
            </div>
            ${conflict.status === "awaiting_decision" ? `
              <div class="action-grid">
                <button class="secondary" data-resolution="withdraw" data-conflict="${esc(conflict.id)}">WITHDRAW</button>
                ${conflict.type === "conquest" ? `<button class="secondary" data-resolution="annex" data-conflict="${esc(conflict.id)}">ANNEX</button>` : ""}
                <button class="secondary" data-resolution="ceasefire" data-conflict="${esc(conflict.id)}">CEASEFIRE</button>
              </div>
            ` : ""}
          `).join("") || `<p class="muted">No conflicts recorded.</p>`
        )}
      </div>
    `;

    $("conflictForm").onsubmit = event => {
      event.preventDefault();

      const form = new FormData(event.currentTarget);

      runAction("conflict", {
        target: form.get("target"),
        objective: form.get("objective"),
        type: form.get("type")
      });
    };

    content.querySelectorAll("[data-resolution]").forEach(button => {
      button.onclick = () => runAction("resolveConflict", {
        conflictId: button.dataset.conflict,
        resolution: button.dataset.resolution
      });
    });
  }

  if (selectedTab === "world") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">GLOBAL SIMULATION</div><h1>World map</h1></div></div>
      <div class="map-panel"><div id="worldMap"></div></div>

      ${panel("Players in this world",
        Object.entries(matchData.players || {}).map(([uid, player]) => `
          <div class="list-row">
            <strong>${esc(player.displayName || "Player")}</strong>
            <span>${player.country ? esc(COUNTRIES[player.country]?.name || player.country) : "Choosing country"}</span>
          </div>
        `).join("")
      )}
    `;

    initialiseWorldMap(country);
  }
}

async function runAction(action, value) {
  if (busy) return;

  setBusy(true);

  try {
    await performAction(action, value);
    notify("Government decision submitted.");
  } catch (error) {
    notify(error.message || "The action could not be completed.", true);
  } finally {
    setBusy(false);
  }
}

function initialiseWorldMap(country) {
  const element = $("worldMap");
  if (!element) return;

  const game = {
    countryCode: country.code,
    countryName: country.name,
    economy: country.economy,
    politics: country.politics,
    territories: { annexed: [] }
  };

  if (!mapInitialised) {
    initialiseMap(game);
    mapInitialised = true;
  } else {
    updateMapGameState(game);
  }
}

onAuthStateChanged(auth, user => {
  currentUser = user;

  if (unsubscribeMatch) {
    unsubscribeMatch();
    unsubscribeMatch = null;
  }

  matchData = null;
  matchId = null;
  mapInitialised = false;
  selectedTab = "overview";

  if (!user) {
    showAuth();
  } else {
    showLobby();
  }
});

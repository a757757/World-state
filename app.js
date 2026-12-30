import {
  auth,
  createAccount,
  login,
  logout,
  observeAuth,
  joinGame,
  chooseCountry,
  observeMatch,
  performAction,
  advanceMonth
} from "./firebase.js";

import { COUNTRIES } from "./data.js";
import { initialiseMap, updateMapGameState } from "./map.js";

const root = document.getElementById("app");

let currentUser = null;
let matchId = null;
let matchData = null;
let unsubscribeMatch = null;
let selectedTab = "overview";
let mapInitialised = false;
let busy = false;

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

const number = (value, digits = 1) =>
  Number(value || 0).toFixed(digits);

function notify(message, error = false) {
  let element = document.getElementById("toast");

  if (!element) {
    element = document.createElement("div");
    element.id = "toast";
    document.body.appendChild(element);
  }

  element.textContent = message;
  element.className = error ? "toast error" : "toast";

  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => element.remove(), 3500);
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll("button").forEach(button => {
    if (button.dataset.noBusy !== "true") {
      button.disabled = value;
    }
  });
}

async function runAction(action, value) {
  if (busy) return;

  setBusy(true);

  try {
    await performAction({ action, value });
    notify("Government decision submitted.");
  } catch (error) {
    notify(error.message || "The action could not be completed.", true);
  } finally {
    setBusy(false);
  }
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
          <label for="email">Email address</label>
          <input id="email" type="email" autocomplete="email" required placeholder="you@example.com">

          <label for="password">Password</label>
          <input id="password" type="password" autocomplete="current-password" required minlength="6" placeholder="At least 6 characters">

          <button id="authSubmit" class="primary full" type="submit">SIGN IN</button>
        </form>

        <p id="authError" class="error-text"></p>
        <p class="tiny muted">Your account is secured through Firebase Authentication.</p>
      </div>
    </main>
  `;

  let registering = false;

  const loginTab = document.getElementById("loginTab");
  const registerTab = document.getElementById("registerTab");
  const form = document.getElementById("authForm");
  const submit = document.getElementById("authSubmit");
  const password = document.getElementById("password");

  function setMode(value) {
    registering = value;
    loginTab.classList.toggle("active", !value);
    registerTab.classList.toggle("active", value);
    submit.textContent = value ? "CREATE ACCOUNT" : "SIGN IN";
    password.autocomplete = value ? "new-password" : "current-password";
    document.getElementById("authError").textContent = "";
  }

  loginTab.addEventListener("click", () => setMode(false));
  registerTab.addEventListener("click", () => setMode(true));

  form.addEventListener("submit", async event => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const pass = password.value;

    submit.disabled = true;
    submit.textContent = "PLEASE WAIT...";

    try {
      if (registering) {
        await createAccount(email, pass);
      } else {
        await login(email, pass);
      }
    } catch (error) {
      document.getElementById("authError").textContent =
        error.code === "auth/email-already-in-use"
          ? "An account already exists with this email."
          : error.code === "auth/invalid-credential"
            ? "Incorrect email or password."
            : error.message || "Authentication failed.";

      submit.disabled = false;
      submit.textContent = registering ? "CREATE ACCOUNT" : "SIGN IN";
    }
  });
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
          <div><strong>17</strong><span>COUNTRIES</span></div>
          <div><strong>LIVE</strong><span>MULTIPLAYER</span></div>
          <div><strong>2026</strong><span>STARTING YEAR</span></div>
        </div>

        <button id="joinButton" class="primary full">FIND A WORLD & JOIN</button>
        <p id="lobbyStatus" class="muted"></p>
      </section>
    </main>
  `;

  document.getElementById("logoutButton").addEventListener("click", () => logout());

  document.getElementById("joinButton").addEventListener("click", async () => {
    const button = document.getElementById("joinButton");
    const status = document.getElementById("lobbyStatus");

    button.disabled = true;
    button.textContent = "FINDING WORLD...";
    status.textContent = "Connecting to the multiplayer server...";

    try {
      const result = await joinGame();
      matchId = result.data.matchId;
      status.textContent = "Connected. Loading your world...";
      subscribeToMatch();
    } catch (error) {
      status.textContent = error.message || "Unable to join a game.";
      button.disabled = false;
      button.textContent = "TRY AGAIN";
    }
  });
}

function subscribeToMatch() {
  if (unsubscribeMatch) unsubscribeMatch();

  unsubscribeMatch = observeMatch(
    matchId,
    data => {
      if (!data) {
        notify("This match is no longer available.", true);
        showLobby();
        return;
      }

      matchData = data;
      renderGame();
    },
    error => notify(error.message || "Connection lost.", true)
  );
}

function getMyCountryCode() {
  return matchData?.players?.[currentUser.uid]?.country || null;
}

function getMyCountry() {
  const code = getMyCountryCode();
  return code ? matchData?.countries?.[code] : null;
}

function showCountrySelection() {
  const owned = matchData.ownership || {};
  const available = Object.entries(COUNTRIES).filter(([code]) => !owned[code]);

  root.innerHTML = `
    <main class="selection-page">
      <div class="brand">WORLD<span>STATE</span></div>
      <div class="eyebrow">CHOOSE YOUR NATION</div>
      <h1>Take your place on the world stage.</h1>
      <p class="muted">Each country can have one player. Your decisions will affect the shared world.</p>

      <div class="selection-grid">
        ${available.map(([code, country]) => `
          <button class="country-choice" data-country="${code}">
            <span class="flag">${esc(country.flag)}</span>
            <span><strong>${esc(country.name)}</strong><small>${esc(code)}</small></span>
            <span class="choice-arrow">→</span>
          </button>
        `).join("")}
      </div>

      <p class="muted">Countries already selected by other players are unavailable.</p>
      <button id="leaveButton" class="secondary">SIGN OUT</button>
    </main>
  `;

  root.querySelectorAll("[data-country]").forEach(button => {
    button.addEventListener("click", async () => {
      const code = button.dataset.country;

      if (busy) return;
      setBusy(true);

      try {
        await chooseCountry({ code });
        notify(`${COUNTRIES[code].name} is now your country.`);
      } catch (error) {
        notify(error.message || "Country selection failed.", true);
      } finally {
        setBusy(false);
      }
    });
  });

  document.getElementById("leaveButton").addEventListener("click", () => logout());
}

function renderGame() {
  if (!getMyCountryCode()) {
    showCountrySelection();
    return;
  }

  const country = getMyCountry();
  if (!country) return;

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  const date = `${monthNames[(matchData.month || 1) - 1]} ${matchData.year}`;

  root.innerHTML = `
    <header class="topbar">
      <div class="brand small">WORLD<span>STATE</span></div>
      <div class="top-country">
        <strong>${esc(country.flag)} ${esc(country.name)}</strong>
        <span>National government</span>
      </div>
      <div class="world-date">
        <small>WORLD DATE</small>
        <strong>${date}</strong>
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
        ["world", "World"]
      ].map(([id, name]) => `
        <button data-tab="${id}" class="${selectedTab === id ? "active" : ""}">${name}</button>
      `).join("")}
    </nav>

    <main class="main-content">
      <div class="metrics-grid">
        ${metric("GDP", number(country.economy.gdp, 3))}
        ${metric("TREASURY", number(country.economy.treasury, 1))}
        ${metric("INFLATION", number(country.economy.inflation) + "%")}
        ${metric("UNEMPLOYMENT", number(country.economy.unemployment) + "%")}
        ${metric("APPROVAL", number(country.politics.approval) + "%")}
        ${metric("DEBT / GDP", number(country.economy.debt) + "%")}
      </div>

      <section id="gameContent"></section>

      <footer class="game-footer">
        <span>WORLDSTATE MULTIPLAYER</span>
        <span>Match ${esc(matchId.slice(0, 8))} · ${Object.keys(matchData.players || {}).length} players connected</span>
      </footer>
    </main>
  `;

  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      selectedTab = button.dataset.tab;
      renderGame();
    });
  });

  document.getElementById("logoutButton").addEventListener("click", () => logout());

  document.getElementById("advanceButton")?.addEventListener("click", async () => {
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

  if (!mapInitialised && selectedTab === "world") {
    initialiseWorldMap(country);
  }

  if (mapInitialised) {
    updateMapGameState({
      countryCode: country.code,
      countryName: country.name,
      economy: country.economy,
      politics: country.politics,
      territories: { annexed: [] }
    });
  }
}

function metric(label, value) {
  return `
    <div class="metric">
      <span>${esc(label)}</span>
      <strong>${esc(value)}</strong>
    </div>
  `;
}

function panel(title, content, extra = "") {
  return `
    <article class="panel ${extra}">
      <h3>${esc(title)}</h3>
      ${content}
    </article>
  `;
}

function renderTab(country) {
  const content = document.getElementById("gameContent");

  if (selectedTab === "overview") {
    content.innerHTML = `
      <div class="section-heading">
        <div><div class="eyebrow">NATIONAL ADMINISTRATION</div><h1>Government overview</h1></div>
        <span class="live-indicator">● LIVE</span>
      </div>

      <div class="dashboard-grid">
        ${panel("Economic performance", `
          <div class="big-number">${number(country.economy.growth)}%</div>
          <p>Current monthly growth estimate</p>
          <div class="stat-row"><span>GDP</span><strong>${number(country.economy.gdp, 3)}</strong></div>
          <div class="stat-row"><span>Inflation</span><strong>${number(country.economy.inflation)}%</strong></div>
          <div class="stat-row"><span>Unemployment</span><strong>${number(country.economy.unemployment)}%</strong></div>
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
          <p>Defence allocation: ${number(country.defence.budget)}%</p>
        `)}

        ${panel("National development", `
          ${Object.entries(country.development).map(([name, value]) => bar(name, value)).join("")}
        `)}
      </div>

      ${panel("Latest national developments", activityHTML(country))}
    `;
  }

  if (selectedTab === "economy") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">NATIONAL FINANCES</div><h1>Economy and budget</h1></div></div>

      <div class="dashboard-grid">
        ${panel("Economic indicators", `
          ${stat("GDP index", number(country.economy.gdp, 3))}
          ${stat("Growth", number(country.economy.growth) + "%")}
          ${stat("Treasury", number(country.economy.treasury))}
          ${stat("Debt / GDP", number(country.economy.debt) + "%")}
          ${stat("Inflation", number(country.economy.inflation) + "%")}
          ${stat("Unemployment", number(country.economy.unemployment) + "%")}
        `)}

        ${panel("Development", Object.entries(country.development).map(([name, value]) => bar(name, value)).join(""))}

        ${panel("Government budget", `
          <p class="muted">Set allocations for the next simulation period. Total spending cannot exceed 100%.</p>
          <form id="budgetForm">
            ${["defence", "education", "healthcare", "infrastructure", "industry", "reserve"].map(name => `
              <label class="field-label">${name}
                <input type="number" min="0" max="100" step="1" name="${name}" value="${Number(country.budget?.[name] ?? (name === "reserve" ? 25 : name === "defence" ? 15 : 12))}">
              </label>
            `).join("")}
            <button class="primary" type="submit">APPLY BUDGET</button>
          </form>
        `, "wide")}

        ${panel("Economic reforms", `
          <p class="muted">Policies require public funding and affect national development.</p>
          <div class="action-grid">
            ${policyButton("education", "Education reform", "12")}
            ${policyButton("healthcare", "Healthcare modernisation", "14")}
            ${policyButton("infrastructure", "Infrastructure programme", "18")}
            ${policyButton("industry", "Industrial development", "16")}
            ${policyButton("welfare", "Household support", "13")}
          </div>
        `, "wide")}
      </div>
    `;

    document.getElementById("budgetForm").addEventListener("submit", event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const budget = Object.fromEntries(
        ["defence", "education", "healthcare", "infrastructure", "industry", "reserve"]
          .map(key => [key, Number(form.get(key))])
      );
      runAction("budget", budget);
    });

    content.querySelectorAll("[data-policy]").forEach(button => {
      button.addEventListener("click", () => runAction("policy", button.dataset.policy));
    });
  }

  if (selectedTab === "government") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">NATIONAL LEADERSHIP</div><h1>Government and cabinet</h1></div></div>
      <div class="dashboard-grid">
        ${panel("Cabinet ministers", country.government.ministers.map(minister => `
          <div class="minister-row">
            <div><strong>${esc(minister.role)}</strong><small>${esc(minister.name)}</small></div>
            <span>${number(minister.competence, 0)} competence</span>
          </div>
        `).join(""))}
        ${panel("Appoint a minister", `
          <form id="ministerForm">
            <label class="field-label">Ministry
              <select name="role">${country.government.ministers.map(m => `<option>${esc(m.role)}</option>`).join("")}</select>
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
        `)}
      </div>
    `;

    document.getElementById("ministerForm").addEventListener("submit", event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      runAction("minister", {
        role: form.get("role"),
        name: form.get("name"),
        competence: Number(form.get("competence"))
      });
    });
  }

  if (selectedTab === "diplomacy") {
    const foreign = Object.entries(COUNTRIES).filter(([code]) => code !== country.code);

    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">INTERNATIONAL RELATIONS</div><h1>Diplomacy</h1></div></div>
      <div class="dashboard-grid">
        ${panel("International standing", `<div class="big-number">${number(country.diplomacy.standing, 0)}/100</div><p>Your country's international reputation.</p>`)}
        ${panel("Diplomatic action", `
          <form id="diplomacyForm">
            <label class="field-label">Country
              <select name="target">${foreign.map(([code, c]) => `<option value="${code}">${esc(c.flag)} ${esc(c.name)}</option>`).join("")}</select>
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
        ${panel("Diplomatic agreements", (country.diplomacy.agreements || []).map(a => `
          <div class="list-row"><strong>${esc(a.type)}</strong><span>${esc(a.partner)}</span></div>
        `).join("") || `<p class="muted">No active agreements.</p>`)}
        ${panel("Diplomatic relations", Object.entries(country.diplomacy.relations || {}).map(([code, score]) => `
          <div class="list-row"><strong>${esc(COUNTRIES[code]?.name || code)}</strong><span>${number(score, 0)}/100</span></div>
        `).join("") || `<p class="muted">No diplomatic relationships recorded yet.</p>`)}
      </div>
    `;

    document.getElementById("diplomacyForm").addEventListener("submit", event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      runAction("diplomacy", {
        target: form.get("target"),
        type: form.get("type")
      });
    });
  }

  if (selectedTab === "defence") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">NATIONAL SECURITY</div><h1>Defence and readiness</h1></div></div>
      <div class="dashboard-grid">
        ${panel("Defence capability", `
          ${bar("Readiness", country.defence.readiness)}
          ${bar("Morale", country.defence.morale)}
          ${bar("Leadership", country.defence.leadership)}
          ${stat("Manpower index", number(country.defence.manpower, 0))}
          ${stat("Defence allocation", number(country.defence.budget) + "%")}
        `)}
        ${panel("Defence leadership", `
          <strong>${esc(country.government.ministers.find(m => m.role === "Defence")?.name || "Not appointed")}</strong>
          <p class="muted">The competence of your defence minister contributes to national defence leadership.</p>
        `)}
        ${panel("Defence spending", `
          <form id="defenceForm">
            <label class="field-label">Defence allocation (%)
              <input name="amount" type="number" min="5" max="45" value="${number(country.defence.budget, 0)}">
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

    document.getElementById("defenceForm").addEventListener("submit", event => {
      event.preventDefault();
      runAction("defence", Number(new FormData(event.currentTarget).get("amount")));
    });

    document.getElementById("conscriptionForm").addEventListener("submit", event => {
      event.preventDefault();
      runAction("conscription", Number(new FormData(event.currentTarget).get("level")));
    });
  }

  if (selectedTab === "world") {
    content.innerHTML = `
      <div class="section-heading"><div><div class="eyebrow">GLOBAL SIMULATION</div><h1>World map</h1></div></div>
      <div class="map-panel">
        <div id="worldMap"></div>
      </div>
      ${panel("Players in this world", Object.entries(matchData.players || {}).map(([uid, player]) => `
        <div class="list-row">
          <strong>${esc(player.displayName || "Player")}</strong>
          <span>${player.country ? esc(COUNTRIES[player.country]?.name || player.country) : "Choosing country"}</span>
        </div>
      `).join(""))}
    `;

    if (!mapInitialised) initialiseWorldMap(country);
    else {
      updateMapGameState({
        countryCode: country.code,
        countryName: country.name,
        economy: country.economy,
        politics: country.politics,
        territories: { annexed: [] }
      });
    }
  }
}

function initialiseWorldMap(country) {
  const element = document.getElementById("worldMap");
  if (!element) return;

  initialiseMap({
    countryCode: country.code,
    countryName: country.name,
    economy: country.economy,
    politics: country.politics,
    territories: { annexed: [] }
  });

  mapInitialised = true;
}

function bar(label, value) {
  const safeValue = Math.max(0, Math.min(100, Number(value) || 0));

  return `
    <div class="bar-row">
      <div><span>${esc(label)}</span><strong>${number(safeValue, 0)}%</strong></div>
      <div class="progress-track"><div class="progress-fill" style="width:${safeValue}%"></div></div>
    </div>
  `;
}

function stat(label, value) {
  return `<div class="stat-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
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

function activityHTML(country) {
  return (country.activity || []).slice(0, 12).map(item => `
    <div class="activity-row">
      <strong>${esc(item.message)}</strong>
      <small>${esc(item.date || "")}</small>
    </div>
  `).join("") || `<p class="muted">No recent national activity.</p>`;
}

observeAuth(user => {
  currentUser = user;

  if (unsubscribeMatch) {
    unsubscribeMatch();
    unsubscribeMatch = null;
  }

  matchData = null;
  matchId = null;
  mapInitialised = false;

  if (!user) {
    showAuth();
    return;
  }

  showLobby();
});

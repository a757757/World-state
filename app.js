
import {
  auth,
  db,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  collection,
  doc,
  onSnapshot,
  callJoinGame,
  callChooseCountry,
  callPerformAction,
  callAdvanceMonth
} from "./firebase.js?v=20270101-1";

import {
  COUNTRIES,
  START_YEAR,
  POLICY_DATA,
  MINISTER_ROLES,
} from "./data.js";

import {
  initialiseMap,
  updateMapGameState
} from "./map.js?v=20270101-1";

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





async function joinGame() {
  return await callJoinGame();
}

async function chooseCountry(code) {
  return await callChooseCountry(code);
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
  return await callPerformAction(action, value);
}

async function advanceMonth() {
  return await callAdvanceMonth();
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
        ["conflicts", "War Room"],
        ["news", "World News"],
        ["world", "World Map"]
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
  const worldMonthName = new Date(matchData.year, matchData.month - 1).toLocaleString("en", { month: "long" });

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
                <option value="alliance">Establish strategic alliance</option>
                <option value="sanction">Impose economic sanctions</option>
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
    const foreign=Object.entries(COUNTRIES).filter(([code])=>code!==country.code);
    const allConflicts=matchData.conflicts||[];
    const activeConflicts=allConflicts.filter(x=>["active","awaiting_decision"].includes(x.status));
    const conflictCard=item=>{
      const attacker=COUNTRIES[item.attacker]?.name||item.attacker;
      const defender=COUNTRIES[item.target]?.name||item.target;
      const progress=Math.max(0,Math.min(100,50+Number(item.score||0)));
      const involved=item.attacker===country.code||item.target===country.code;
      return `
        <article class="war-card">
          <div class="war-card-head"><span class="eyebrow">${esc(item.status||"ACTIVE")}</span><strong>${esc(attacker)} <span>VS</span> ${esc(defender)}</strong></div>
          <p class="war-objective"><b>Objective:</b> ${esc(item.objective||"Not specified")}</p>
          <div class="war-progress-label"><span>Defender</span><strong>${esc(item.advantage||"Contested")}</strong><span>Attacker</span></div>
          <div class="war-progress"><div class="war-progress-defender" style="width:${100-progress}%"></div><div class="war-progress-attacker" style="width:${progress}%"></div></div>
          <div class="war-stats"><span>Attacker position: ${Math.round(progress)}%</span><span>Exhaustion: ${Number(item.exhaustion||0)}/30</span><span>Started: ${esc(item.started||"—")}</span></div>
          ${item.status==="awaiting_decision"&&involved?`<div class="action-grid war-actions"><button class="secondary" data-resolution="withdraw" data-conflict="${esc(item.id)}">WITHDRAW</button><button class="secondary" data-resolution="ceasefire" data-conflict="${esc(item.id)}">CEASEFIRE</button>${item.attacker===country.code&&item.type==="conquest"?`<button class="danger" data-resolution="annex" data-conflict="${esc(item.id)}">ANNEX</button>`:""}</div>`:""}
        </article>`;
    };
    content.innerHTML=`
      <div class="section-heading"><div><div class="eyebrow">GLOBAL CONFLICT MONITOR</div><h1>War Room</h1></div><span class="live-indicator">● GLOBAL INTELLIGENCE</span></div>
      <div class="dashboard-grid war-summary">
        ${panel("Active conflicts",`<div class="big-number">${activeConflicts.length}</div><p>Conflicts currently affecting the world.</p>`)}
        ${panel("Your country's involvement",`<div class="big-number">${allConflicts.filter(x=>x.attacker===country.code||x.target===country.code).length}</div><p>Wars and crises involving your government.</p>`)}
      </div>
      <div class="dashboard-grid war-room-grid">
        ${panel("Declare a political objective",`
          <form id="conflictForm">
            <label class="field-label">Target country<select name="target">${foreign.map(([code,item])=>`<option value="${code}">${esc(item.flag)} ${esc(item.name)}</option>`).join("")}</select></label>
            <label class="field-label">Political objective<input name="objective" maxlength="120" required placeholder="Describe the political objective"></label>
            <label class="field-label">Resolution framework<select name="type"><option value="limited">Limited objective and withdrawal</option><option value="conquest">Conquest and annexation</option></select></label>
            <button class="primary" type="submit">DECLARE OBJECTIVE</button>
          </form>
          <p class="muted">War outcomes are abstract national-level simulations. No tactical military instructions are modelled.</p>
        `)}
        ${panel("How the war simulation works",`<p class="muted">Each month, national readiness, morale, leadership, political stability and economic capacity contribute to an abstract balance score. Both governments can see the same public status. Exhaustion rises over time and decisive outcomes trigger a political resolution.</p>`)}
      </div>
      <h2 class="subheading">Active conflicts worldwide</h2>
      <div class="war-list">${activeConflicts.map(conflictCard).join("")||'<p class="muted">No active conflicts. The international situation is currently stable.</p>'}</div>
      <h2 class="subheading">Conflict history</h2>
      <div class="war-list">${allConflicts.filter(x=>!["active","awaiting_decision"].includes(x.status)).map(conflictCard).join("")||'<p class="muted">No conflicts have concluded yet.</p>'}</div>
    `;
    $("conflictForm").onsubmit=event=>{event.preventDefault();const form=new FormData(event.currentTarget);runAction("conflict",{target:form.get("target"),objective:form.get("objective"),type:form.get("type")});};
    content.querySelectorAll("[data-resolution]").forEach(button=>{button.onclick=()=>runAction("resolveConflict",{conflictId:button.dataset.conflict,resolution:button.dataset.resolution});});
  }

  if (selectedTab === "news") {
    const events=(matchData.events||[]).slice(0,80);
    const active=(matchData.conflicts||[]).filter(x=>["active","awaiting_decision"].includes(x.status));
    content.innerHTML=`
      <div class="section-heading"><div><div class="eyebrow">INTERNATIONAL BROADCAST</div><h1>World News</h1></div><span class="live-indicator">● LIVE GLOBAL FEED</span></div>
      <div class="news-layout">
        <section class="news-feed">
          ${events.map(item=>`
            <article class="news-item ${esc(item.importance||"normal")}">
              <div class="news-meta"><span>${esc(item.category||"WORLD")}</span><time>${esc(item.date||"")}</time></div>
              <h3>${esc(item.headline||item.message||"World development")}</h3>
              <p>${esc(item.description||"")}</p>
            </article>
          `).join("")||'<article class="news-item"><h3>Quiet on the world stage</h3><p>Major international developments will appear here as players make decisions and the simulation advances.</p></article>'}
        </section>
        <aside class="news-sidebar">
          ${panel("Active conflicts",active.map(item=>`
            <div class="intel-war"><strong>${esc(COUNTRIES[item.attacker]?.name||item.attacker)} vs ${esc(COUNTRIES[item.target]?.name||item.target)}</strong>
            <small>${esc(item.status)} · ${esc(item.objective)}</small>
            <div class="progress-track"><div class="progress-fill" style="width:${Math.max(0,Math.min(100,50+Number(item.score||0)*2))}%"></div></div>
            <small>${esc(item.advantage||"Contested")} · ${Math.round(50+Number(item.score||0)*2)}% attacker progress</small></div>
          `).join("")||'<p class="muted">No active international conflicts.</p>')}
          ${panel("World at a glance",`${stat("Countries",Object.keys(COUNTRIES).length)}${stat("Players",Object.keys(matchData.players||{}).length)}${stat("Active conflicts",active.length)}${stat("World date",worldMonthName+" "+matchData.year)}`)}
        </aside>
      </div>`;
  }

  if (selectedTab === "world") {
    content.innerHTML=`
      <div class="section-heading"><div><div class="eyebrow">GLOBAL SIMULATION</div><h1>World map & intelligence</h1></div></div>
      <div class="map-toolbar"><button id="worldViewBtn" class="secondary active">GLOBAL VIEW</button><button id="regionalViewBtn" class="secondary">REGIONAL VIEW</button><button id="nationalViewBtn" class="secondary">NATIONAL VIEW</button></div>
      <div class="map-panel"><div id="worldMap"></div></div>
      <div class="dashboard-grid map-details">
        ${panel("Selected country",`<h2 id="mapCountryName">${esc(country.name)}</h2><p id="mapCountryInfo" class="muted">Select a country on the map to inspect it.</p><div id="mapCountryStats"></div>`)}
        ${panel("Global intelligence",`${stat("Countries represented",Object.keys(COUNTRIES).length)}${stat("Player governments",Object.keys(matchData.players||{}).length)}${stat("Active conflicts",(matchData.conflicts||[]).filter(x=>["active","awaiting_decision"].includes(x.status)).length)}${stat("Recorded world events",(matchData.events||[]).length)}<p class="muted">The map updates as the shared simulation changes.</p>`)}
      </div>
      ${panel("Players in this world",Object.entries(matchData.players||{}).map(([uid,player])=>`<div class="list-row"><strong>${esc(player.displayName||"Player")}</strong><span>${player.country?esc(COUNTRIES[player.country]?.name||player.country):"Choosing country"}</span></div>`).join(""))}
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

  initialiseMap(game);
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

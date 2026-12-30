const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

initializeApp();

const db = getFirestore();

const COUNTRIES = {
  FRA: ["France", "🇫🇷", 1.1, 100, 112, 1.8, 7.5],
  DEU: ["Germany", "🇩🇪", 1.2, 110, 65, 2.2, 5.9],
  USA: ["United States", "🇺🇸", 28, 200, 120, 2.7, 4.2],
  GBR: ["United Kingdom", "🇬🇧", 3.5, 90, 100, 2.5, 4.5],
  JOR: ["Jordan", "🇯🇴", 0.05, 55, 90, 2, 21],
  QAT: ["Qatar", "🇶🇦", 0.22, 150, 45, 1.5, 0.2],
  PSE: ["Palestine", "🇵🇸", 0.02, 15, 45, 8, 25],
  LBN: ["Lebanon", "🇱🇧", 0.03, 12, 150, 15, 11],
  SYR: ["Syria", "🇸🇾", 0.02, 10, 60, 25, 20],
  CHN: ["China", "🇨🇳", 18, 180, 85, 0.5, 5.1],
  RUS: ["Russia", "🇷🇺", 2.2, 80, 20, 8, 2.5],
  JPN: ["Japan", "🇯🇵", 4.2, 95, 250, 2.5, 2.6],
  IND: ["India", "🇮🇳", 3.9, 90, 82, 4.5, 7.5],
  TUR: ["Turkey", "🇹🇷", 1.1, 50, 30, 35, 9],
  BRA: ["Brazil", "🇧🇷", 2.2, 65, 85, 4.5, 7],
  CAN: ["Canada", "🇨🇦", 2.1, 85, 105, 2.1, 6.5],
  SAU: ["Saudi Arabia", "🇸🇦", 1.1, 120, 30, 2, 3.5]
};

const ROLES = [
  "Finance",
  "Foreign Affairs",
  "Defence",
  "Interior",
  "Education",
  "Health",
  "Industry",
  "Infrastructure"
];

function requireUser(request) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Please sign in first.");
  }

  return request.auth.uid;
}

function newCountry(code) {
  const c = COUNTRIES[code];

  return {
    code,
    name: c[0],
    flag: c[1],

    economy: {
      gdp: c[2],
      treasury: c[3],
      debt: c[4],
      inflation: c[5],
      unemployment: c[6],
      growth: 2
    },

    politics: {
      approval: 55,
      stability: 70,
      parliament: 55
    },

    government: {
      ministers: ROLES.map((role, i) => ({
        role,
        name: ["Alex Morgan", "Samira Hassan", "Daniel Reed",
          "Omar Khalil", "Maya Laurent", "James Wilson",
          "Sarah Bennett", "Adam Clarke"][i],
        competence: 65 + i * 3,
        loyalty: 70 + i * 2
      }))
    },

    defence: {
      budget: 15,
      readiness: 55,
      morale: 65,
      leadership: 60,
      manpower: 100,
      conscription: 0
    },

    development: {
      education: 50,
      healthcare: 50,
      infrastructure: 50,
      industry: 50
    },

    diplomacy: {
      standing: 50,
      relations: {},
      agreements: [],
      sanctions: []
    },

    policies: [],
    wars: [],
    activity: []
  };
}

function initialCountries() {
  const result = {};

  for (const code of Object.keys(COUNTRIES)) {
    result[code] = newCountry(code);
  }

  return result;
}

function addActivity(country, message) {
  country.activity.unshift({
    message,
    date: new Date().toISOString()
  });

  country.activity = country.activity.slice(0, 40);
}

async function findOrCreateMatch(uid) {
  const existing = await db.collection("matches")
    .where("status", "==", "active")
    .limit(20)
    .get();

  for (const match of existing.docs) {
    const data = match.data();

    if (Object.keys(data.players || {}).length < 17) {
      return match.id;
    }
  }

  const ref = db.collection("matches").doc();

  await ref.set({
    status: "active",
    createdAt: FieldValue.serverTimestamp(),
    month: 1,
    year: 2026,
    host: uid,
    players: {},
    countries: initialCountries(),
    ownership: {},
    worldActivity: [{
      message: "A new WORLDSTATE simulation has begun.",
      date: new Date().toISOString()
    }]
  });

  return ref.id;
}

exports.joinGame = onCall(async request => {
  const uid = requireUser(request);

  const userRef = db.collection("users").doc(uid);
  const userSnap = await userRef.get();

  let matchId = userSnap.exists ? userSnap.data().matchId : null;

  if (matchId) {
    const match = await db.collection("matches").doc(matchId).get();

    if (match.exists && match.data().status === "active") {
      return { matchId };
    }
  }

  matchId = await findOrCreateMatch(uid);

  await db.runTransaction(async transaction => {
    const matchRef = db.collection("matches").doc(matchId);
    const matchSnap = await transaction.get(matchRef);

    if (!matchSnap.exists || matchSnap.data().status !== "active") {
      throw new HttpsError("failed-precondition", "This match is unavailable.");
    }

    const players = matchSnap.data().players || {};

    if (!players[uid]) {
      players[uid] = {
        joinedAt: new Date().toISOString(),
        country: null,
        displayName: request.auth.token.name || "Player"
      };
    }

    transaction.update(matchRef, { players });
    transaction.set(userRef, {
      matchId,
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
  });

  return { matchId };
});

exports.chooseCountry = onCall(async request => {
  const uid = requireUser(request);
  const code = request.data.code;

  if (!COUNTRIES[code]) {
    throw new HttpsError("invalid-argument", "Invalid country.");
  }

  const user = await db.collection("users").doc(uid).get();

  if (!user.exists || !user.data().matchId) {
    throw new HttpsError("failed-precondition", "Join a game first.");
  }

  const matchRef = db.collection("matches").doc(user.data().matchId);

  await db.runTransaction(async transaction => {
    const snap = await transaction.get(matchRef);

    if (!snap.exists) {
      throw new HttpsError("not-found", "Game not found.");
    }

    const game = snap.data();
    const players = game.players || {};
    const ownership = game.ownership || {};

    if (!players[uid]) {
      throw new HttpsError("permission-denied", "You are not in this game.");
    }

    if (players[uid].country) {
      throw new HttpsError("failed-precondition", "You already chose a country.");
    }

    if (ownership[code]) {
      throw new HttpsError("already-exists", "That country already has a player.");
    }

    players[uid].country = code;
    ownership[code] = uid;

    const country = game.countries[code];
    addActivity(country, "A new government has taken office.");

    transaction.update(matchRef, {
      players,
      ownership,
      countries: game.countries
    });
  });

  return { success: true };
});

exports.performAction = onCall(async request => {
  const uid = requireUser(request);

  const { action, value } = request.data || {};

  const user = await db.collection("users").doc(uid).get();

  if (!user.exists || !user.data().matchId) {
    throw new HttpsError("failed-precondition", "No active game.");
  }

  const matchRef = db.collection("matches").doc(user.data().matchId);

  await db.runTransaction(async transaction => {
    const snap = await transaction.get(matchRef);

    if (!snap.exists) {
      throw new HttpsError("not-found", "Game not found.");
    }

    const game = snap.data();
    const player = game.players?.[uid];
    const code = player?.country;

    if (!code || !game.countries?.[code]) {
      throw new HttpsError("failed-precondition", "Choose a country first.");
    }

    const country = game.countries[code];
    const economy = country.economy;
    const politics = country.politics;

    switch (action) {
      case "budget": {
        const budget = value;

        if (!budget || typeof budget !== "object") {
          throw new HttpsError("invalid-argument", "Invalid budget.");
        }

        const total = Object.values(budget).reduce((a, b) => a + Number(b), 0);

        if (total > 100 || total < 0 ||
            Object.values(budget).some(v => !Number.isFinite(Number(v)) || Number(v) < 0)) {
          throw new HttpsError("invalid-argument", "Budget must total 100% or less.");
        }

        country.budget = budget;
        country.defence.budget = Number(budget.defence || 0);

        addActivity(country, "The national budget was revised.");
        break;
      }

      case "minister": {
        const { role, name, competence } = value || {};
        const minister = country.government.ministers.find(m => m.role === role);

        if (!minister || typeof name !== "string" || name.length > 50) {
          throw new HttpsError("invalid-argument", "Invalid minister appointment.");
        }

        minister.name = name;
        minister.competence = Math.max(20, Math.min(100, Number(competence) || 60));

        if (role === "Defence") {
          country.defence.leadership = minister.competence;
        }

        addActivity(country, `${role} minister appointed.`);
        break;
      }

      case "policy": {
        const policies = {
          education: { cost: 12, sector: "education", amount: 8 },
          healthcare: { cost: 14, sector: "healthcare", amount: 10 },
          infrastructure: { cost: 18, sector: "infrastructure", amount: 12 },
          industry: { cost: 16, sector: "industry", amount: 12 },
          welfare: { cost: 13, sector: null, amount: 0 }
        };

        const policy = policies[value];

        if (!policy) {
          throw new HttpsError("invalid-argument", "Unknown policy.");
        }

        if (economy.treasury < policy.cost) {
          throw new HttpsError("failed-precondition", "Insufficient treasury.");
        }

        economy.treasury -= policy.cost;

        if (policy.sector) {
          country.development[policy.sector] = Math.min(
            100,
            country.development[policy.sector] + policy.amount
          );
        }

        if (value === "welfare") {
          politics.approval = Math.min(100, politics.approval + 3);
        }

        if (value === "industry") {
          economy.growth += 0.3;
        }

        addActivity(country, `Policy introduced: ${value}.`);
        break;
      }

      case "diplomacy": {
        const { target, type } = value || {};

        if (!COUNTRIES[target] || target === code) {
          throw new HttpsError("invalid-argument", "Invalid diplomatic partner.");
        }

        country.diplomacy.relations[target] =
          country.diplomacy.relations[target] || 0;

        if (type === "improve") {
          country.diplomacy.relations[target] = Math.min(
            100,
            country.diplomacy.relations[target] + 10
          );
          country.diplomacy.standing = Math.min(100, country.diplomacy.standing + 1);
        } else if (type === "trade") {
          country.diplomacy.agreements.push({
            type: "Trade agreement",
            partner: target,
            date: new Date().toISOString()
          });
          country.economy.growth += 0.15;
          country.diplomacy.relations[target] += 5;
        } else if (type === "condemn") {
          country.diplomacy.relations[target] = Math.max(
            -100,
            country.diplomacy.relations[target] - 10
          );
          country.diplomacy.standing = Math.max(0, country.diplomacy.standing - 1);
        } else {
          throw new HttpsError("invalid-argument", "Unknown diplomatic action.");
        }

        addActivity(country, `Diplomatic action involving ${target}.`);
        break;
      }

      case "conscription": {
        const level = Number(value);

        if (![0, 1, 2].includes(level)) {
          throw new HttpsError("invalid-argument", "Invalid conscription level.");
        }

        country.defence.conscription = level;
        country.defence.manpower = 100 + level * 15;

        politics.approval = Math.max(0, politics.approval - level * 2);

        addActivity(country, "National service policy changed.");
        break;
      }

      case "defence": {
        const amount = Number(value);

        if (!Number.isFinite(amount) || amount < 5 || amount > 45) {
          throw new HttpsError("invalid-argument", "Defence budget must be 5–45%.");
        }

        country.defence.budget = amount;
        addActivity(country, "Defence budget changed.");
        break;
      }

      default:
        throw new HttpsError("invalid-argument", "Unknown game action.");
    }

    transaction.update(matchRef, {
      [`countries.${code}`]: country
    });
  });

  return { success: true };
});

exports.advanceMonth = onCall(async request => {
  const uid = requireUser(request);

  const user = await db.collection("users").doc(uid).get();

  if (!user.exists || !user.data().matchId) {
    throw new HttpsError("failed-precondition", "No active game.");
  }

  const matchRef = db.collection("matches").doc(user.data().matchId);

  await db.runTransaction(async transaction => {
    const snap = await transaction.get(matchRef);
    const game = snap.data();

    if (!game || game.status !== "active") {
      throw new HttpsError("failed-precondition", "Match unavailable.");
    }

    if (game.host !== uid) {
      throw new HttpsError("permission-denied", "Only the match host can advance the month.");
    }

    const now = Date.now();
    const lastAdvance = game.lastAdvance?.toMillis?.() || 0;

    if (now - lastAdvance < 15000) {
      throw new HttpsError("resource-exhausted", "Please wait before advancing again.");
    }

    const countries = game.countries;

    for (const country of Object.values(countries)) {
      const e = country.economy;
      const p = country.politics;
      const d = country.defence;
      const budget = country.budget || {
        defence: 15,
        education: 15,
        healthcare: 15,
        infrastructure: 15,
        industry: 15,
        reserve: 25
      };

      const competence = country.government.ministers.reduce(
        (sum, minister) => sum + minister.competence,
        0
      ) / Math.max(1, country.government.ministers.length);

      const development =
        Object.values(country.development).reduce((a, b) => a + b, 0) / 400;

      const investment = Number(budget.industry || 0) +
        Number(budget.infrastructure || 0);

      const economicPressure =
        Math.max(0, e.debt - 100) * 0.006 +
        Math.max(0, e.inflation - 5) * 0.03 +
        Math.max(0, e.unemployment - 10) * 0.02;

      e.growth = Math.max(
        -8,
        Math.min(
          12,
          1.2 + (competence - 60) * 0.025 +
          investment * 0.018 +
          development * 0.5 -
          economicPressure
        )
      );

      e.gdp = Math.max(0.001, e.gdp * (1 + e.growth / 1200));

      e.inflation = Math.max(
        0,
        Math.min(100, e.inflation + (e.growth > 3 ? 0.08 : -0.03))
      );

      e.unemployment = Math.max(
        0,
        Math.min(100, e.unemployment - e.growth * 0.025)
      );

      const spending = Number(budget.defence || 0) +
        Number(budget.education || 0) +
        Number(budget.healthcare || 0) +
        Number(budget.infrastructure || 0) +
        Number(budget.industry || 0);

      e.treasury += (100 - spending) * 0.04 - 2;

      e.debt = Math.max(0, e.debt + (spending > 80 ? 0.25 : -0.05));

      d.readiness = Math.max(
        0,
        Math.min(100, d.readiness + (d.budget - 15) * 0.08)
      );

      d.morale = Math.max(
        0,
        Math.min(100, d.morale + (p.stability - 60) * 0.025)
      );

      p.stability = Math.max(
        0,
        Math.min(
          100,
          p.stability + (competence - 60) * 0.015 -
          Math.max(0, e.inflation - 8) * 0.08
        )
      );

      p.approval = Math.max(
        0,
        Math.min(
          100,
          p.approval + (e.growth - 2) * 0.12 -
          Math.max(0, e.unemployment - 10) * 0.04
        )
      );

      p.parliament = Math.max(
        0,
        Math.min(100, p.parliament + (p.approval - p.parliament) * 0.02)
      );
    }

    let month = game.month + 1;
    let year = game.year;

    if (month > 12) {
      month = 1;
      year++;
    }

    transaction.update(matchRef, {
      countries,
      month,
      year,
      lastAdvance: FieldValue.serverTimestamp(),
      worldActivity: [{
        message: `The world simulation has advanced to ${month}/${year}.`,
        date: new Date().toISOString()
      }, ...(game.worldActivity || []).slice(0, 49)]
    });
  });

  return { success: true };
});

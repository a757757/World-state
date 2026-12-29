
import {
  COUNTRIES, START_YEAR, INITIAL_MINISTERS,
  MINISTER_ROLES, POLICY_DATA, EVENT_TEMPLATES
} from "./data.js";

import {
  initialiseMap, updateMapGameState, markTerritorialChange
} from "./map.js";

"use strict";

const $ = id => document.getElementById(id);
const clamp = (v,min,max) => Math.max(min,Math.min(max,Number(v)||0));
const rand = (min,max) => Math.random()*(max-min)+min;
const pick = arr => arr[Math.floor(Math.random()*arr.length)];
const SAVE_KEY = "worldstate_save_v2";

let game = null;
let pendingEvent = null;
let selectedPolicy = null;
let mapStarted = false;
let activeTab = "overview";

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
}

function fmt(v,d=1) { return Number(v||0).toFixed(d); }
function dateString() {
  return new Date(game.year,game.month-1,1).toLocaleString("en",{month:"long",year:"numeric"});
}
function activity(message) {
  game.activity.unshift({message,date:dateString()});
  game.activity = game.activity.slice(0,80);
}
function notify(message) {
  const n=$("notification");
  if(!n) return;
  n.textContent=message;
  n.classList.remove("hidden");
  clearTimeout(notify.timer);
  notify.timer=setTimeout(()=>n.classList.add("hidden"),3500);
}
function text(id,value) { if($(id)) $(id).textContent=value; }
function html(id,value) { if($(id)) $(id).innerHTML=value; }

function makeGame(code) {
  const c=COUNTRIES[code];
  if(!c) return null;

  return {
    countryCode:code,countryName:c.name,month:1,year:START_YEAR,monthNumber:0,
    leader:c.leader,role:"Head of Government",party:c.party,
    economy:{
      gdp:c.gdp,inflation:c.inflation,unemployment:c.unemployment,
      debt:c.debt,approval:c.approval,treasury:c.treasury,trade:c.trade,
      growth:1.5,budgetBalance:0,publicServices:60,infrastructure:50,
      industry:50,education:50,healthcare:50
    },
    politics:{
      approval:c.approval,stability:c.stability,parliament:c.parliament,
      oppositionStrength:40,corruption:20,publicTrust:50,protests:0,
      lastElection:0,electionCycle:c.electionCycle,midterm:!!c.midterm,
      governmentStatus:"In office",electionResults:[]
    },
    government:{
      ministers:structuredClone(INITIAL_MINISTERS),
      budget:{defence:15,healthcare:20,education:15,infrastructure:15,welfare:15,industry:10,reserve:10}
    },
    diplomacy:{
      relations:structuredClone(c.relations||{}),sanctions:[],
      tradeAgreements:[],internationalStanding:50
    },
    military:{readiness:55,morale:65,defenceCapacity:50},
    territories:{controlled:[],disputed:[],lost:[]},
    policies:[],events:[],activity:[],flags:{opposition:false,gameOver:false}
  };
}

function initialise() {
  $("countrySelect").innerHTML=Object.entries(COUNTRIES).map(([code,c])=>
    `<option value="${code}">${esc(c.flag)} ${esc(c.name)}</option>`
  ).join("");

  $("countrySelect").addEventListener("change",previewCountry);
  $("startButton").addEventListener("click",startGame);
  $("nextTurnButton").addEventListener("click",nextMonth);
  $("saveGame").addEventListener("click",saveGame);
  $("loadGame").addEventListener("click",loadGame);
  $("newGame").addEventListener("click",newGame);
  $("applyBudget").addEventListener("click",applyBudget);
  $("sendChat").addEventListener("click",sendChat);

  $("chatInput").addEventListener("keydown",e=>{
    if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendChat();}
  });

  $("navigation").addEventListener("click",e=>{
    const button=e.target.closest("[data-tab]");
    if(button) switchTab(button.dataset.tab);
  });

  document.addEventListener("click",handleActions);
  previewCountry();
}

function previewCountry() {
  const c=COUNTRIES[$("countrySelect").value];
  html("countryPreview",`<h3>${esc(c.flag)} ${esc(c.name)}</h3>
    <p>${esc(c.system)}</p><p>Leader: ${esc(c.leader)}</p>
    <p>Governing party: ${esc(c.party)}</p>`);
}

function startGame() {
  game=makeGame($("countrySelect").value);
  if(!game) return;
  pendingEvent=null;selectedPolicy=null;mapStarted=false;
  $("setupScreen").classList.add("hidden");
  $("gameScreen").classList.remove("hidden");
  activity(`You formed a government in ${game.countryName}.`);
  renderAll();
  notify(`Simulation started: ${game.countryName}`);
}

function saveGame() {
  if(!game) return;
  localStorage.setItem(SAVE_KEY,JSON.stringify(game));
  notify("Game saved.");
}
function loadGame() {
  const raw=localStorage.getItem(SAVE_KEY);
  if(!raw){notify("No saved game found.");return;}
  try {
    game=JSON.parse(raw);
    pendingEvent=null;mapStarted=false;
    $("setupScreen").classList.add("hidden");
    $("gameScreen").classList.remove("hidden");
    renderAll();notify("Saved game loaded.");
  } catch { notify("Save could not be loaded."); }
}
function newGame() {
  if(!confirm("Start a new simulation?")) return;
  game=null;pendingEvent=null;mapStarted=false;
  $("gameScreen").classList.add("hidden");
  $("setupScreen").classList.remove("hidden");
}

function switchTab(tab) {
  if(!game) return;
  activeTab=tab;
  document.querySelectorAll(".tab-panel").forEach(p=>p.classList.add("hidden"));
  $(`tab-${tab}`)?.classList.remove("hidden");
  document.querySelectorAll("[data-tab]").forEach(b=>
    b.classList.toggle("active",b.dataset.tab===tab)
  );
  if(tab==="map") {
    if(!mapStarted) {
      mapStarted=true;
      initialiseMap(game,(code,name)=>{
        if(code!==game.countryCode) {
          text("mapCountryName",name);
          text("mapCountryInfo",`Foreign country: ${name}. Diplomatic relations can be managed from the diplomacy tab.`);
        }
      });
    } else updateMapGameState(game);
  }
}

function handleActions(e) {
  const policy=e.target.closest("[data-policy]");
  if(policy){selectPolicy(policy.dataset.policy);return;}

  const implement=e.target.closest("#implementPolicy");
  if(implement){implementPolicy();return;}

  const diplomacy=e.target.closest("[data-diplomacy]");
  if(diplomacy){diplomaticAction(diplomacy.dataset.diplomacy);return;}

  const eventChoice=e.target.closest("[data-event-choice]");
  if(eventChoice){resolveEvent(Number(eventChoice.dataset.eventChoice));return;}

  const dismiss=e.target.closest("[data-dismiss]");
  if(dismiss){dismissMinister(Number(dismiss.dataset.dismiss));return;}

  if(e.target.closest("#appointMinister")){appointMinister();return;}

  const goto=e.target.closest("[data-goto]");
  if(goto)switchTab(goto.dataset.goto);
}

function nextMonth() {
  if(!game)return;
  if(pendingEvent){notify("Resolve the current decision first.");switchTab("events");return;}
  if(game.flags.gameOver)return;

  game.monthNumber++;
  game.month++;
  if(game.month>12){game.month=1;game.year++;}

  simulateEconomy();
  simulatePolitics();
  simulateDiplomacy();
  simulateMilitary();
  elections();
  generateMonthlyEvents();

  activity(`Monthly government report: ${dateString()}.`);
  renderAll();
  localStorage.setItem(SAVE_KEY,JSON.stringify(game));
}

function simulateEconomy() {
  const e=game.economy,b=game.government.budget;
  const spending=Object.values(b).reduce((a,v)=>a+v,0);
  const growthBoost=game.policies.reduce((a,p)=>a+p.growth,0);
  const investment=(b.infrastructure*.009)+(b.education*.006)+(b.industry*.012);
  e.growth=clamp(1.2+investment+growthBoost-e.inflation*.12-game.diplomacy.sanctions.length*.3+rand(-.3,.3),-8,10);
  e.gdp*=1+e.growth/1200;

  e.inflation=clamp(e.inflation+(b.welfare*.008+b.infrastructure*.004-b.reserve*.025)+rand(-.12,.12),-1,40);
  e.unemployment=clamp(e.unemployment-(b.industry*.012+b.infrastructure*.006+e.growth*.05)*.08+rand(-.08,.08),1,35);

  const income=e.gdp*.015+e.trade*.002;
  const costs=e.gdp*(spending/100)*.012;
  e.budgetBalance=income-costs;
  e.treasury+=e.budgetBalance;

  if(e.treasury<0){e.debt+=Math.abs(e.treasury)*.03;e.treasury=0;}
  else if(e.budgetBalance<0)e.debt+=Math.abs(e.budgetBalance)*.15;
  else e.debt=Math.max(0,e.debt-e.budgetBalance*.04);

  e.publicServices=clamp(e.publicServices+(b.healthcare-20)*.015+(b.education-15)*.01,0,100);
  e.infrastructure=clamp(e.infrastructure+(b.infrastructure-15)*.012,0,100);
  e.industry=clamp(e.industry+(b.industry-10)*.01,0,100);
  e.education=clamp(e.education+(b.education-15)*.01,0,100);
  e.healthcare=clamp(e.healthcare+(b.healthcare-20)*.01,0,100);
  e.trade=clamp(e.trade+(game.diplomacy.sanctions.length?-.15:.05),-100,100);
}

function simulatePolitics() {
  const p=game.politics,e=game.economy;
  let change=0;
  if(e.growth>2)change+=.3;
  if(e.growth<0)change-=.5;
  if(e.inflation>5)change-=.35;
  if(e.inflation>10)change-=.5;
  if(e.unemployment>10)change-=.3;
  if(e.unemployment<5)change+=.15;

  change+=game.policies.reduce((a,p)=>a+p.approval*.08,0);
  p.approval=clamp(p.approval+change+rand(-.25,.25),0,100);
  p.stability=clamp(p.stability+(p.approval-50)*.008-p.protests*.015-p.corruption*.002+rand(-.15,.15),0,100);
  p.publicTrust=clamp(p.publicTrust+(p.approval-p.publicTrust)*.03-p.corruption*.002,0,100);
  p.protests=clamp(p.protests+(p.approval<35?1.5:-.8)+(e.inflation>10?.7:0)+rand(-.4,.4),0,100);
}

function simulateDiplomacy() {
  for(const code in game.diplomacy.relations) {
    game.diplomacy.relations[code]=clamp(game.diplomacy.relations[code]+rand(-.15,.15),-100,100);
  }
  game.diplomacy.internationalStanding=clamp(game.diplomacy.internationalStanding-game.diplomacy.sanctions.length*.2+rand(-.15,.15),0,100);
}
function simulateMilitary() {
  const m=game.military,d=game.government.budget.defence;
  m.readiness=clamp(m.readiness+(d-15)*.025+rand(-.2,.2),0,100);
  m.morale=clamp(m.morale+(game.politics.approval-50)*.003+rand(-.15,.15),0,100);
  m.defenceCapacity=clamp(m.defenceCapacity+(d-15)*.01,0,100);
}

function elections() {
  const p=game.politics;
  const elapsed=game.monthNumber-p.lastElection;
  if(p.midterm&&game.countryCode==="USA"&&elapsed===24) {
    const result=clamp(p.approval+rand(-12,12),0,100);
    p.parliament=clamp(p.parliament+(result<45?-12:5),0,100);
    activity(`United States midterm election: governing party support ${fmt(result)}%.`);
    game.events.unshift({title:"Midterm election results",description:`The governing party received an estimated ${fmt(result)}% support in this simulation's midterm assessment.`,date:dateString(),resolved:true});
  }
  if(elapsed>=p.electionCycle) {
    const result=clamp(p.approval+(p.stability-50)*.15+rand(-10,10),0,100);
    const won=result>=45;
    p.electionResults.push({year:game.year,result,won});
    p.lastElection=game.monthNumber;
    p.governmentStatus=won?"Re-elected":"Defeated";
    p.parliament=clamp(won?45+result*.45:35+result*.3,5,95);
    game.flags.opposition=!won;
    game.role=won?"Head of Government":"Opposition Leader";
    activity(won?"Your government won the general election.":"Your government lost the general election.");
    game.events.unshift({title:"General election results",description:won?"Your party retained office.":"Your party lost office and moved into opposition.",date:dateString(),resolved:true});
  }
}

function generateMonthlyEvents() {
  const count=2+Math.floor(Math.random()*3);
  const available=[...EVENT_TEMPLATES];
  for(let i=0;i<count;i++) {
    const template=pick(available.length?available:EVENT_TEMPLATES);
    const event=structuredClone(template);
    event.date=dateString();
    event.resolved=false;
    event.id=crypto.randomUUID();
    game.events.unshift(event);
  }
  game.events=game.events.slice(0,60);
  activity(`${count} new national and international developments were reported.`);
}

function resolveEvent(index) {
  if(!pendingEvent)return;
  const choice=pendingEvent.choices[index];
  if(!choice)return;
  const fx=choice.effects||{};
  game.politics.approval=clamp(game.politics.approval+(fx.approval||0),0,100);
  game.politics.stability=clamp(game.politics.stability+(fx.stability||0),0,100);
  game.politics.parliament=clamp(game.politics.parliament+(fx.parliament||0),0,100);
  game.economy.treasury+=fx.treasury||0;
  game.economy.inflation=clamp(game.economy.inflation+(fx.inflation||0),-1,40);
  game.economy.growth=clamp(game.economy.growth+(fx.growth||0),-8,10);
  game.economy.trade=clamp(game.economy.trade+(fx.trade||0),-100,100);
  game.diplomacy.internationalStanding=clamp(game.diplomacy.internationalStanding+(fx.standing||0),0,100);

  pendingEvent.resolved=true;
  pendingEvent.choice=choice.label;
  activity(`Decision: ${choice.label}. ${choice.description}`);
  pendingEvent=null;
  renderAll();
}

function selectPolicy(key) {
  const p=POLICY_DATA[key];
  if(!p)return;
  selectedPolicy=key;
  html("policyDetails",`
    <h3>${esc(p.name)}</h3>
    <p>${esc(p.description)}</p>
    <p><strong>Estimated cost:</strong> ${p.cost} treasury units</p>
    <p><strong>Implementation period:</strong> ${p.duration} months</p>
    <h4>Potential benefits</h4><ul>${p.benefits.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>
    <h4>Risks and challenges</h4><ul>${p.risks.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>
    <button id="implementPolicy" class="primary-btn" ${game.flags.opposition?"disabled":""}>INTRODUCE THIS REFORM</button>
  `);
}

function implementPolicy() {
  if(!selectedPolicy||game.flags.opposition)return;
  const p=POLICY_DATA[selectedPolicy];
  if(game.policies.some(x=>x.key===selectedPolicy)){notify("This reform has already been introduced.");return;}
  if(game.economy.treasury<p.cost){notify("Insufficient treasury funds.");return;}

  game.economy.treasury-=p.cost;
  game.policies.push({
    key:selectedPolicy,name:p.name,cost:p.cost,duration:p.duration,
    remaining:p.duration,growth:p.growth,approval:p.approval,
    effects:structuredClone(p.effects)
  });
  activity(`Parliamentary process began for ${p.name}.`);
  notify(`${p.name} introduced. Implementation has begun.`);
  selectedPolicy=null;
  renderAll();
}

function applyBudget() {
  if(game.flags.opposition){notify("You are in opposition and cannot set the national budget.");return;}
  const keys=Object.keys(game.government.budget),next={};
  for(const key of keys)next[key]=Number($(`budget-${key}`)?.value??game.government.budget[key]);
  const total=Object.values(next).reduce((a,b)=>a+b,0);
  if(total>100){notify(`Your allocations total ${total}%. Maximum is 100%.`);return;}
  game.government.budget=next;
  activity("The government approved a revised national budget.");
  renderAll();notify("Budget updated.");
}

function diplomaticAction(action) {
  if(game.flags.opposition){notify("You cannot conduct official diplomacy while in opposition.");return;}
  const target=$("diplomacyCountry").value;
  if(!target||target===game.countryCode)return;
  const r=game.diplomacy.relations;
  const current=Number(r[target]??0);
  if(action==="improve")r[target]=clamp(current+8,-100,100);
  if(action==="trade"){r[target]=clamp(current+4,-100,100);game.economy.trade+=2;game.diplomacy.tradeAgreements.push(target);}
  if(action==="condemn")r[target]=clamp(current-7,-100,100);
  if(action==="sanction"){
    if(game.diplomacy.sanctions.includes(target)){notify("Already sanctioned.");return;}
    r[target]=clamp(current-15,-100,100);
    game.diplomacy.sanctions.push(target);
  }
  activity(`Diplomatic action "${action}" taken regarding ${COUNTRIES[target].name}.`);
  renderAll();
}

function dismissMinister(i) {
  if(game.flags.opposition)return;
  const m=game.government.ministers[i];
  if(!m)return;
  game.government.ministers.splice(i,1);
  activity(`${m.name} was dismissed as Minister of ${m.role}.`);
  renderGovernment();
}
function appointMinister() {
  if(game.flags.opposition||game.government.ministers.length>=8)return;
  const name=prompt("Minister's name?");
  if(!name?.trim())return;
  const roles=game.government.ministers.map(m=>m.role);
  const role=MINISTER_ROLES.find(r=>!roles.includes(r))||"Minister without portfolio";
  game.government.ministers.push({name:name.trim(),role,competence:Math.round(rand(45,85)),loyalty:Math.round(rand(45,90))});
  renderGovernment();
}

/* EVENTS: clicking a news item opens its full explanation and choices */
function renderEvents() {
  const feed=$("eventFeed");
  if(!feed)return;
  const pending=game.events.filter(e=>!e.resolved);
  const news=game.events.filter(e=>e.resolved);

  feed.innerHTML=game.events.map(event=>{
    const open=!event.resolved;
    return `<article class="panel event-item">
      <small>${esc(event.category||"DEVELOPMENT")} · ${esc(event.date)}</small>
      <h3>${esc(event.title)}</h3>
      <p>${esc(event.description)}</p>
      ${open?`<div class="event-choices">${event.choices.map((choice,i)=>`
        <div class="policy-card">
          <h4>${esc(choice.label)}</h4>
          <p>${esc(choice.description)}</p>
          <button class="secondary-btn" data-event-id="${esc(event.id)}" data-event-choice="${i}">CHOOSE THIS RESPONSE</button>
        </div>`).join("")}</div>`:`<p class="muted">Resolved${event.choice?` · Decision: ${esc(event.choice)}`:""}</p>`}
    </article>`;
  }).join("")||"<p>No events recorded.</p>";
}

function renderAll() {
  if(!game)return;
  text("worldDate",dateString());
  text("countryHeading",`${COUNTRIES[game.countryCode].flag} ${game.countryName}`);
  text("leaderHeading",`${game.leader} — ${game.role}`);
  text("metricGDP",fmt(game.economy.gdp,2));
  text("metricInflation",fmt(game.economy.inflation)+"%");
  text("metricUnemployment",fmt(game.economy.unemployment)+"%");
  text("metricApproval",fmt(game.politics.approval)+"%");
  text("metricDebt",fmt(game.economy.debt)+"%");
  text("metricBalance",fmt(game.economy.budgetBalance,2));
  renderOverview();renderGovernment();renderEconomy();renderDiplomacy();renderEvents();
  html("activityLog",game.activity.slice(0,25).map(a=>`<div class="activity-item"><small>${esc(a.date)}</small><p>${esc(a.message)}</p></div>`).join(""));
  if(mapStarted)updateMapGameState(game);
}

function renderOverview() {
  const e=game.economy,p=game.politics;
  html("nationalSituation",`<p>Economic growth: ${fmt(e.growth)}%</p><p>Political stability: ${fmt(p.stability)}/100</p><p>Public trust: ${fmt(p.publicTrust)}/100</p><p>Protests: ${fmt(p.protests)}/100</p>`);
  html("governmentSummary",`<p>Leader: ${esc(game.leader)}</p><p>Party: ${esc(game.party)}</p><p>Position: ${esc(game.role)}</p><p>Parliament: ${fmt(p.parliament)}%</p>`);
  html("politicalSituation",`<p>Approval: ${fmt(p.approval)}%</p><p>Stability: ${fmt(p.stability)}</p><p>Corruption: ${fmt(p.corruption)}</p><p>Opposition strength: ${fmt(p.oppositionStrength)}</p>`);
  html("electionCalendar",`<p>Next general election in approximately ${Math.max(0,p.electionCycle-(game.monthNumber-p.lastElection))} months.</p><p>Status: ${esc(p.governmentStatus)}</p>`);
  html("latestDevelopments",game.activity.slice(0,6).map(a=>`<div class="activity-item"><small>${esc(a.date)}</small><p>${esc(a.message)}</p></div>`).join(""));
}

function renderGovernment() {
  html("ministerList",game.government.ministers.map((m,i)=>`
    <div class="minister"><strong>${esc(m.role)}</strong><p>${esc(m.name)}</p>
    <p>Competence: ${m.competence} · Loyalty: ${m.loyalty}</p>
    ${game.flags.opposition?"":`<button class="danger-btn" data-dismiss="${i}">Dismiss</button>`}</div>
  `).join("")+(!game.flags.opposition&&game.government.ministers.length<8?'<button id="appointMinister" class="secondary-btn">APPOINT MINISTER</button>':""));
  html("parliamentInfo",`<p>Parliamentary support: ${fmt(game.politics.parliament)}%</p><p>Government status: ${esc(game.politics.governmentStatus)}</p>`);
  html("policyList",Object.entries(POLICY_DATA).map(([key,p])=>`
    <div class="policy-card"><h4>${esc(p.name)}</h4><p>${esc(p.description)}</p>
    <button class="secondary-btn" data-policy="${key}">VIEW REFORM</button></div>`).join(""));
}

function renderEconomy() {
  const e=game.economy;
  html("economicOutlook",`<p>GDP index: ${fmt(e.gdp,2)}</p><p>Growth: ${fmt(e.growth)}%</p><p>Inflation: ${fmt(e.inflation)}%</p><p>Unemployment: ${fmt(e.unemployment)}%</p><p>Debt: ${fmt(e.debt)}%</p><p>Treasury: ${fmt(e.treasury)}</p>`);
  const sectors=[["Infrastructure",e.infrastructure],["Industry",e.industry],["Education",e.education],["Healthcare",e.healthcare],["Public services",e.publicServices]];
  html("sectorList",sectors.map(([name,v])=>`<p>${name}: ${fmt(v)}/100</p><div class="progress-track"><div class="progress-fill" style="width:${clamp(v,0,100)}%"></div></div>`).join(""));
  html("budgetControls",Object.entries(game.government.budget).map(([key,v])=>`
    <label class="budget-control"><span>${esc(key)}</span><strong id="budget-value-${key}">${v}%</strong>
    <input type="range" min="0" max="50" step="1" id="budget-${key}" value="${v}" ${game.flags.opposition?"disabled":""}></label>`).join(""));
  Object.keys(game.government.budget).forEach(k=>$(`budget-${k}`)?.addEventListener("input",e=>text(`budget-value-${k}`,e.target.value+"%")));
}

function renderDiplomacy() {
  const select=$("diplomacyCountry"),old=select.value;
  select.innerHTML=Object.entries(COUNTRIES).filter(([code])=>code!==game.countryCode).map(([code,c])=>`<option value="${code}">${esc(c.flag)} ${esc(c.name)}</option>`).join("");
  if(old&&old!==game.countryCode)select.value=old;
  html("diplomacyList",Object.entries(game.diplomacy.relations).map(([code,v])=>`<div class="diplomacy-item"><strong>${esc(COUNTRIES[code]?.name||code)}</strong><p>Relationship: ${fmt(v)}/100</p></div>`).join(""));
  text("internationalStanding",fmt(game.diplomacy.internationalStanding)+"/100");
  html("sanctionsList",game.diplomacy.sanctions.map(c=>`<p>${esc(COUNTRIES[c]?.name||c)}</p>`).join("")||"<p>No active sanctions.</p>");
}

function sendMessage(sender,message) {
  const el=document.createElement("div");
  el.className=`chat-message ${sender}`;
  const strong=document.createElement("strong");strong.textContent=sender==="user"?"You":"WORLDSTATE Adviser";
  const p=document.createElement("p");p.textContent=message;
  el.append(strong,p);$("chatMessages").append(el);$("chatMessages").scrollTop=$("chatMessages").scrollHeight;
}

async function sendChat() {
  const input=$("chatInput"),message=input.value.trim();
  if(!message)return;
  input.value="";sendMessage("user",message);text("aiStatus","Thinking...");
  try {
    const response=await fetch("/api/advisor",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
      message,country:game.countryName,date:dateString(),
      economy:game.economy,politics:game.politics,diplomacy:game.diplomacy,
      policies:game.policies,events:game.events.slice(0,8)
    })});
    if(!response.ok)throw new Error("AI backend unavailable");
    const data=await response.json();
    sendMessage("assistant",data.reply);
    text("aiStatus","AI connected");
  } catch(error) {
    sendMessage("assistant",localAdvice(message));
    text("aiStatus","Local fallback — AI backend not connected");
  }
}

function localAdvice(message) {
  const q=message.toLowerCase(),e=game.economy,p=game.politics;
  if(q.includes("education"))return `Education is currently ${fmt(e.education)}/100. The National Education Reform costs ${POLICY_DATA.education.cost} treasury units and takes ${POLICY_DATA.education.duration} months in this simulation.`;
  if(q.includes("inflation"))return `Inflation is ${fmt(e.inflation)}%. Consider supply-side improvements, targeted household support and carefully managed public spending.`;
  if(q.includes("debt")||q.includes("budget"))return `Debt is ${fmt(e.debt)}% of GDP. Your current budget balance is ${fmt(e.budgetBalance)}. Review spending priorities and the quality of public investment.`;
  if(q.includes("election")||q.includes("approval"))return `Approval is ${fmt(p.approval)}%, with parliamentary support at ${fmt(p.parliament)}%. Economic performance and public trust will influence your electoral position.`;
  return `Your government currently has ${fmt(p.approval)}% approval and ${fmt(p.stability)}/100 stability. Assess this decision's fiscal, political, diplomatic and long-term consequences. The external AI service is not connected yet.`;
}

document.addEventListener("DOMContentLoaded",initialise);

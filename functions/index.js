const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { START_YEAR, COUNTRIES, MINISTER_ROLES, INITIAL_MINISTERS, POLICY_DATA } = require("./game-data");

initializeApp();
const db = getFirestore();
const MAX_PLAYERS = Object.keys(COUNTRIES).length;

function requireUser(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
  return request.auth.uid;
}
function fail(condition, code, message) {
  if (!condition) throw new HttpsError(code, message);
}
function bounded(value, min, max, fallback=min) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
function makeCountry(code) {
  const s = COUNTRIES[code];
  return {
    code, name:s.name, flag:s.flag,
    economy:{gdp:s.gdp,growth:0,treasury:s.treasury,inflation:s.inflation,unemployment:s.unemployment,debt:s.debt,trade:s.trade},
    politics:{approval:s.approval,stability:s.stability,parliament:s.parliament,electionMonths:s.electionCycle},
    development:{education:50,healthcare:50,infrastructure:50,industry:50},
    budget:{defence:15,education:12,healthcare:12,infrastructure:12,industry:12,reserve:37},
    government:{ministers:JSON.parse(JSON.stringify(INITIAL_MINISTERS)),reforms:[]},
    diplomacy:{standing:50,relations:{...(s.relations||{})},agreements:[]},
    defence:{budget:15,readiness:50,morale:65,leadership:60,manpower:100,conscription:0},
    wars:[],activity:[{message:"The government has taken office.",date:START_YEAR+"-01"}]
  };
}
function makeWorld(uid, displayName) {
  const countries={};
  for (const code of Object.keys(COUNTRIES)) countries[code]=makeCountry(code);
  return {
    status:"open",host:uid,year:START_YEAR,month:1,
    players:{[uid]:{displayName:String(displayName||"Player").slice(0,50),country:null,joinedAt:Date.now()}},
    ownership:{},countries,events:[],conflicts:[],
    history:[{message:"A new world simulation has begun.",date:START_YEAR+"-01"}],
    createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()
  };
}
async function locateOrJoin(uid, displayName) {
  const userRef=db.collection("users").doc(uid);
  const userSnap=await userRef.get();
  const saved=userSnap.exists ? userSnap.data().matchId : null;
  if (saved) {
    const savedRef=db.collection("matches").doc(saved);
    const savedSnap=await savedRef.get();
    if (savedSnap.exists && savedSnap.data().status==="open" && savedSnap.data().players?.[uid]) return saved;
  }
  const candidates=await db.collection("matches").where("status","==","open").limit(20).get();
  for (const candidate of candidates.docs) {
    const joined=await db.runTransaction(async tx=>{
      const snap=await tx.get(candidate.ref);
      if(!snap.exists) return false;
      const world=snap.data(), players=world.players||{};
      if(world.status!=="open" || Object.keys(players).length>=MAX_PLAYERS) return false;
      if(players[uid]) return true;
      tx.update(candidate.ref,{
        ["players."+uid]:{displayName:String(displayName||"Player").slice(0,50),country:null,joinedAt:Date.now()},
        updatedAt:FieldValue.serverTimestamp()
      });
      return true;
    });
    if(joined) {
      await userRef.set({matchId:candidate.id,updatedAt:FieldValue.serverTimestamp()},{merge:true});
      return candidate.id;
    }
  }
  const ref=db.collection("matches").doc();
  await ref.set(makeWorld(uid,displayName));
  await userRef.set({matchId:ref.id,updatedAt:FieldValue.serverTimestamp()},{merge:true});
  return ref.id;
}
exports.joinGame=onCall({ region: "me-central1" }, async request =>{
  const uid=requireUser(request);
  const matchId=await locateOrJoin(uid,request.auth.token.name||request.auth.token.email?.split("@")[0]||"Player");
  return {matchId};
});
exports.chooseCountry=onCall({ region: "me-central1" }, async request =>{
  const uid=requireUser(request), code=request.data?.code;
  fail(typeof code==="string" && Object.prototype.hasOwnProperty.call(COUNTRIES,code),"invalid-argument","Invalid country.");
  const userSnap=await db.collection("users").doc(uid).get();
  fail(userSnap.exists && userSnap.data().matchId,"failed-precondition","Join a world first.");
  const ref=db.collection("matches").doc(userSnap.data().matchId);
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    fail(snap.exists,"not-found","World not found.");
    const world=snap.data(), player=world.players?.[uid];
    fail(!!player,"permission-denied","You are not a member of this world.");
    fail(!player.country,"failed-precondition","You have already selected a country.");
    fail(!world.ownership?.[code],"already-exists","That country has already been selected.");
    player.country=code;
    world.ownership=world.ownership||{};
    world.ownership[code]=uid;
    world.countries[code].activity.unshift({message:"A new government has taken office.",date:world.year+"-"+String(world.month).padStart(2,"0")});
    tx.update(ref,{players:world.players,ownership:world.ownership,countries:world.countries,updatedAt:FieldValue.serverTimestamp()});
  });
  return {success:true};
});
exports.performAction=onCall({ region: "me-central1" }, async request =>{
  const uid=requireUser(request), action=request.data?.action, value=request.data?.value;
  const userSnap=await db.collection("users").doc(uid).get();
  fail(userSnap.exists && userSnap.data().matchId,"failed-precondition","No active world.");
  const ref=db.collection("matches").doc(userSnap.data().matchId);
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    fail(snap.exists,"not-found","World not found.");
    const world=snap.data(), code=world.players?.[uid]?.country;
    fail(!!code && !!world.countries?.[code],"failed-precondition","Choose a country first.");
    const c=world.countries[code], e=c.economy, p=c.politics, date=world.year+"-"+String(world.month).padStart(2,"0");
    c.activity=c.activity||[];
    const log=msg=>{c.activity.unshift({message:msg,date});c.activity=c.activity.slice(0,30);};
    switch(action){
      case "budget":{
        fail(value && typeof value==="object" && !Array.isArray(value),"invalid-argument","Invalid budget.");
        const keys=["defence","education","healthcare","infrastructure","industry","reserve"];
        fail(Object.keys(value).every(k=>keys.includes(k)),"invalid-argument","Unknown budget category.");
        const vals=keys.map(k=>Number(value[k]??0));
        fail(vals.every(v=>Number.isFinite(v)&&v>=0&&v<=100)&&vals.reduce((a,b)=>a+b,0)<=100,"invalid-argument","Budget allocations must total no more than 100%.");
        c.budget=Object.fromEntries(keys.map((k,i)=>[k,vals[i]])); c.defence.budget=vals[0]; log("The government revised its national budget."); break;
      }
      case "policy":{
        const policy=POLICY_DATA[value];
        fail(!!policy,"invalid-argument","Unknown policy.");
        fail(e.treasury>=policy.cost,"failed-precondition","Insufficient treasury funds.");
        c.government.reforms=c.government.reforms||[];
        fail(!c.government.reforms.some(x=>x.id===value),"already-exists","This policy has already been introduced.");
        e.treasury-=policy.cost;
        c.government.reforms.push({id:value,name:policy.name,remaining:policy.duration,effects:policy.effects,growth:policy.growth,approval:policy.approval});
        log("Introduced "+policy.name+"."); break;
      }
      case "minister":{
        const {role,name,competence}=value||{};
        fail(MINISTER_ROLES.includes(role)&&typeof name==="string"&&name.trim().length>=2,"invalid-argument","Enter a valid minister and ministry.");
        const minister={role,name:name.trim().slice(0,50),competence:bounded(competence,20,100,60),loyalty:70};
        const i=c.government.ministers.findIndex(x=>x.role===role);
        if(i>=0)c.government.ministers[i]=minister;else c.government.ministers.push(minister);
        log(minister.name+" was appointed Minister of "+role+"."); break;
      }
      case "diplomacy":{
        const {target,type}=value||{};
        fail(COUNTRIES[target]&&target!==code&&world.countries[target],"invalid-argument","Invalid diplomatic target.");
        c.diplomacy.relations=c.diplomacy.relations||{};
        const other=world.countries[target], old=Number(c.diplomacy.relations[target]??0);
        if(type==="improve"){
          c.diplomacy.relations[target]=Math.min(100,old+5);
          other.diplomacy.relations[code]=Math.min(100,Number(other.diplomacy.relations[code]||0)+2);
          log("Diplomatic relations with "+other.name+" improved.");
        }else if(type==="trade"){
          c.diplomacy.agreements.push({type:"Trade proposal",partner:other.name,status:"Proposed",date});
          log("A trade agreement was proposed to "+other.name+".");
        }else if(type==="condemn"){
          c.diplomacy.relations[target]=Math.max(-100,old-8);
          c.diplomacy.standing=Math.max(0,c.diplomacy.standing-1);
          log("The government publicly condemned "+other.name+".");
        }else throw new HttpsError("invalid-argument","Unknown diplomatic action.");
        break;
      }
      case "defence":{
        const amount=Number(value);
        fail(Number.isFinite(amount)&&amount>=5&&amount<=45,"invalid-argument","Defence allocation must be between 5% and 45%.");
        c.defence.budget=amount;c.budget.defence=amount;log("Defence budget allocation updated.");break;
      }
      case "conscription":{
        const level=Number(value);
        fail([0,1,2].includes(level),"invalid-argument","Invalid national service policy.");
        c.defence.conscription=level;log("National service policy changed.");break;
      }
      case "conflict":{
        const {target,objective,type}=value||{};
        fail(COUNTRIES[target]&&target!==code&&world.countries[target],"invalid-argument","Invalid target.");
        fail(["limited","conquest"].includes(type),"invalid-argument","Invalid conflict objective.");
        c.wars=c.wars||[];world.conflicts=world.conflicts||[];
        fail(!c.wars.some(w=>w.target===target&&w.status==="active"),"already-exists","There is already an active conflict with this country.");
        const conflict={id:db.collection("_ids").doc().id,attacker:code,target,objective:String(objective||"Political objective").slice(0,120),type,score:0,exhaustion:0,status:"active",started:date};
        c.wars.push(conflict);world.conflicts.push(conflict);
        log("A political conflict was declared involving "+world.countries[target].name+".");break;
      }
      case "resolveConflict":{
        const {conflictId,resolution}=value||{};
        const conflict=(c.wars||[]).find(x=>x.id===conflictId);
        fail(conflict&&conflict.status==="awaiting_decision","failed-precondition","No conflict is awaiting a decision.");
        fail(["withdraw","annex","ceasefire"].includes(resolution),"invalid-argument","Invalid resolution.");
        if(resolution==="annex"){
          fail(conflict.type==="conquest","failed-precondition","This conflict does not permit annexation.");
          const owner=world.ownership?.[conflict.target];
          if(owner&&world.players[owner]) world.players[owner].country=null;
          world.ownership=world.ownership||{};world.ownership[conflict.target]=uid;
        }
        conflict.status=resolution==="annex"?"annexed":"ended";conflict.resolution=resolution;
        log("Conflict with "+world.countries[conflict.target].name+" ended: "+resolution+".");break;
      }
      default: throw new HttpsError("invalid-argument","Unknown government action.");
    }
    tx.update(ref,{countries:world.countries,players:world.players,ownership:world.ownership,conflicts:world.conflicts||[],updatedAt:FieldValue.serverTimestamp()});
  });
  return {success:true};
});
exports.advanceMonth=onCall({ region: "me-central1" }, async request =>{
  const uid=requireUser(request);
  const userSnap=await db.collection("users").doc(uid).get();
  fail(userSnap.exists&&userSnap.data().matchId,"failed-precondition","No active world.");
  const ref=db.collection("matches").doc(userSnap.data().matchId);
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    fail(snap.exists,"not-found","World not found.");
    const w=snap.data();
    fail(w.status==="open","failed-precondition","World is unavailable.");
    fail(w.host===uid,"permission-denied","Only the world host can advance the month.");
    const last=w.lastAdvance?.toMillis?.()||0;
    fail(Date.now()-last>=10000,"resource-exhausted","Please wait before advancing again.");
    if(w.month>=12){w.month=1;w.year++;}else w.month++;
    for(const c of Object.values(w.countries)){
      const e=c.economy,p=c.politics,b=c.budget,d=c.development;
      const finance=c.government.ministers.find(x=>x.role==="Finance");
      const industry=c.government.ministers.find(x=>x.role==="Industry");
      const investment=(Number(b.education||0)+Number(b.healthcare||0)+Number(b.infrastructure||0)+Number(b.industry||0))/100;
      e.growth=0.15+investment*0.45+(Number(industry?.competence||60)-60)*0.003-Math.max(0,e.inflation-5)*0.025;
      e.gdp=Math.max(0.001,e.gdp*(1+e.growth/100));
      e.inflation=Math.max(0,e.inflation+(b.defence>30?0.08:-0.015)+(e.debt>120?0.025:0));
      e.unemployment=Math.max(0.1,e.unemployment-(d.industry/100)*0.08-(d.infrastructure/100)*0.04);
      const income=e.gdp*0.025, spending=e.gdp*investment*0.018;
      e.treasury+=income-spending;e.debt=Math.max(0,e.debt+(spending>income?0.25:-0.1));
      e.trade=Math.max(0,Math.min(100,e.trade+e.growth*0.1));
      for(const key of Object.keys(d)) d[key]=Math.min(100,d[key]+Number(b[key]||0)*0.008);
      const reforms=c.government.reforms||[];
      for(const reform of reforms) if(reform.remaining>0){
        reform.remaining--;
        for(const [key,effect] of Object.entries(reform.effects||{})){
          if(key==="unemployment")e.unemployment=Math.max(0,e.unemployment+effect/12);
          else if(d[key]!==undefined)d[key]=Math.min(100,d[key]+effect/12);
        }
        e.growth+=Number(reform.growth||0)/12;p.approval+=Number(reform.approval||0)/12;
      }
      c.government.reforms=reforms.filter(x=>x.remaining>0);
      const defence=c.government.ministers.find(x=>x.role==="Defence");
      c.defence.leadership=bounded(defence?.competence,0,100,60);
      c.defence.readiness=bounded(c.defence.readiness+(c.defence.budget-15)*0.08,0,100);
      c.defence.manpower=100+c.defence.conscription*15;
      p.approval=bounded(p.approval+(e.growth>0.3?0.2:-0.2)-Math.max(0,e.inflation-5)*0.04,0,100);
      p.stability=bounded(p.stability+(p.approval-50)*0.015-Math.max(0,e.unemployment-10)*0.02,0,100);
      p.electionMonths--;
      const date=w.year+"-"+String(w.month).padStart(2,"0");
      if(p.electionMonths<=0){
        p.electionMonths=48;p.parliament=bounded(p.approval+Math.random()*10-5,10,95);
        p.approval=bounded(p.approval+(p.parliament-50)*0.08,0,100);
        c.activity.unshift({message:"A national election was held and parliamentary support was recalculated.",date});
      }
      c.activity.unshift({message:"Monthly economic and political simulation completed. Growth: "+Number(e.growth).toFixed(1)+"%.",date});
      c.activity=c.activity.slice(0,30);
    }
    // Conflict progression is abstract political pressure and national capacity only.
    w.conflicts=w.conflicts||[];
    for(const conflict of w.conflicts){
      if(conflict.status!=="active")continue;
      const a=w.countries[conflict.attacker],d=w.countries[conflict.target];
      if(!a||!d)continue;
      const ac=a.defence.readiness*.25+a.defence.morale*.2+a.defence.leadership*.15+a.politics.stability*.2+a.economy.gdp*.2;
      const dc=d.defence.readiness*.25+d.defence.morale*.2+d.defence.leadership*.15+d.politics.stability*.2+d.economy.gdp*.2;
      conflict.score+=bounded((ac-dc)*.035,-8,8);conflict.exhaustion+=2;
      const local=a.wars.find(x=>x.id===conflict.id);
      if(conflict.score>=25){conflict.status="awaiting_decision";if(local)local.status="awaiting_decision";}
      else if(conflict.score<=-25||conflict.exhaustion>=30){conflict.status="ended";conflict.resolution="stalemate";if(local){local.status="ended";local.resolution="stalemate";}}
    }
    const date=w.year+"-"+String(w.month).padStart(2,"0");
    w.history.unshift({message:"The world advanced to "+w.month+"/"+w.year+".",date});
    w.history=w.history.slice(0,100);
    tx.update(ref,{year:w.year,month:w.month,countries:w.countries,conflicts:w.conflicts,history:w.history,lastAdvance:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
  });
  return {success:true};
});

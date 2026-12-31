import {
  collection, doc, getDoc, getDocs, query, where, limit,
  runTransaction, setDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { COUNTRIES, START_YEAR, MINISTER_ROLES, INITIAL_MINISTERS, POLICY_DATA } from "./data.js";

const MAX_PLAYERS = Object.keys(COUNTRIES).length;
const fail = (ok, message) => { if (!ok) throw new Error(message); };
const bounded = (v, min, max, fallback = min) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const makeCountry = code => {
  const s = COUNTRIES[code];
  return {
    code, name:s.name, flag:s.flag,
    economy:{gdp:s.gdp,growth:0,treasury:s.treasury,inflation:s.inflation,unemployment:s.unemployment,debt:s.debt,trade:s.trade},
    politics:{approval:s.approval,stability:s.stability,parliament:s.parliament,electionMonths:s.electionCycle},
    development:{education:50,healthcare:50,infrastructure:50,industry:50},
    budget:{defence:15,education:12,healthcare:12,infrastructure:12,industry:12,reserve:37},
    government:{ministers:structuredClone(INITIAL_MINISTERS),reforms:[]},
    diplomacy:{standing:50,relations:{...(s.relations||{})},agreements:[]},
    defence:{budget:15,readiness:50,morale:65,leadership:60,manpower:100,conscription:0},
    wars:[],activity:[{message:"The government has taken office.",date:START_YEAR+"-01"}]
  };
};
const makeWorld = (uid, displayName) => {
  const countries = {};
  for (const code of Object.keys(COUNTRIES)) countries[code] = makeCountry(code);
  return {
    status:"open",host:uid,year:START_YEAR,month:1,
    players:{[uid]:{displayName:String(displayName||"Player").slice(0,50),country:null,joinedAt:Date.now()}},
    ownership:{},countries,events:[],conflicts:[],
    history:[{message:"A new world simulation has begun.",date:START_YEAR+"-01"}],
    createdAt:serverTimestamp(),updatedAt:serverTimestamp()
  };
};

const addWorldEvent = (world,event) => {
  world.events=Array.isArray(world.events)?world.events:[];
  world.events.unshift({id:crypto.randomUUID(),category:event.category||"WORLD",headline:String(event.headline||"World development").slice(0,140),description:String(event.description||"").slice(0,500),date:event.date||(world.year+"-"+String(world.month).padStart(2,"0")),importance:event.importance||"normal",conflictId:event.conflictId||null,createdAt:Date.now()});
  world.events=world.events.slice(0,150);
};
export function createSparkBackend(db) {
  async function getMatchId(uid) {
    const snap = await getDoc(doc(db,"users",uid));
    return snap.exists() ? snap.data().matchId : null;
  }

  async function joinGame(user) {
    const uid = user.uid;
    const displayName = user.displayName || user.email?.split("@")[0] || "Player";
    const userRef = doc(db,"users",uid);
    const saved = await getMatchId(uid);
    if (saved) {
      const savedSnap = await getDoc(doc(db,"matches",saved));
      if (savedSnap.exists() && savedSnap.data().status === "open" && savedSnap.data().players?.[uid]) return {matchId:saved};
    }
    const candidates = await getDocs(query(collection(db,"matches"),where("status","==","open"),limit(20)));
    for (const candidate of candidates.docs) {
      const ref = candidate.ref;
      const joined = await runTransaction(db,async tx=>{
        const snap = await tx.get(ref);
        if (!snap.exists()) return false;
        const world = snap.data(), players = world.players || {};
        if (world.status !== "open" || Object.keys(players).length >= MAX_PLAYERS) return false;
        if (players[uid]) return true;
        tx.update(ref,{["players."+uid]:{displayName:String(displayName).slice(0,50),country:null,joinedAt:Date.now()},updatedAt:serverTimestamp()});
        return true;
      });
      if (joined) {
        await setDoc(userRef,{matchId:candidate.id,updatedAt:serverTimestamp()},{merge:true});
        return {matchId:candidate.id};
      }
    }
    const ref = doc(collection(db,"matches"));
    await setDoc(ref,makeWorld(uid,displayName));
    await setDoc(userRef,{matchId:ref.id,updatedAt:serverTimestamp()},{merge:true});
    return {matchId:ref.id};
  }

  async function chooseCountry(user, code) {
    const uid=user.uid;
    fail(typeof code==="string" && Object.hasOwn(COUNTRIES,code),"Invalid country.");
    const matchId=await getMatchId(uid);
    fail(matchId,"Join a world first.");
    const ref=doc(db,"matches",matchId);
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);
      fail(snap.exists(),"World not found.");
      const w=snap.data(), p=w.players?.[uid];
      fail(!!p,"You are not a member of this world.");
      fail(!p.country,"You have already selected a country.");
      fail(!w.ownership?.[code],"That country has already been selected.");
      p.country=code; w.ownership=w.ownership||{}; w.ownership[code]=uid;
      w.countries[code].activity.unshift({message:"A new government has taken office.",date:w.year+"-"+String(w.month).padStart(2,"0")});
      tx.update(ref,{players:w.players,ownership:w.ownership,countries:w.countries,updatedAt:serverTimestamp()});
    });
    return {success:true};
  }

  async function performAction(user, action, value) {
    const uid=user.uid, matchId=await getMatchId(uid);
    fail(matchId,"No active world.");
    const ref=doc(db,"matches",matchId);
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref); fail(snap.exists(),"World not found.");
      const w=snap.data(), code=w.players?.[uid]?.country;
      fail(!!code && !!w.countries?.[code],"Choose a country first.");
      const c=w.countries[code], e=c.economy, date=w.year+"-"+String(w.month).padStart(2,"0");
      c.activity=c.activity||[];
      const log=msg=>{c.activity.unshift({message:msg,date});c.activity=c.activity.slice(0,30);};
      switch(action){
        case "budget":{
          fail(value && typeof value==="object" && !Array.isArray(value),"Invalid budget.");
          const keys=["defence","education","healthcare","infrastructure","industry","reserve"];
          fail(Object.keys(value).every(k=>keys.includes(k)),"Unknown budget category.");
          const vals=keys.map(k=>Number(value[k]??0));
          fail(vals.every(v=>Number.isFinite(v)&&v>=0&&v<=100)&&vals.reduce((a,b)=>a+b,0)<=100,"Budget allocations must total no more than 100%.");
          c.budget=Object.fromEntries(keys.map((k,i)=>[k,vals[i]]));c.defence.budget=vals[0];log("The government revised its national budget.");break;
        }
        case "policy":{
          const p=POLICY_DATA[value];fail(!!p,"Unknown policy.");
          fail(e.treasury>=p.cost,"Insufficient treasury funds.");
          c.government.reforms=c.government.reforms||[];
          fail(!c.government.reforms.some(x=>x.id===value),"This policy has already been introduced.");
          e.treasury-=p.cost;c.government.reforms.push({id:value,name:p.name,remaining:p.duration,effects:p.effects,growth:p.growth,approval:p.approval});
          log("Introduced "+p.name+".");break;
        }
        case "minister":{
          const {role,name,competence}=value||{};
          fail(MINISTER_ROLES.includes(role)&&typeof name==="string"&&name.trim().length>=2,"Enter a valid minister and ministry.");
          const m={role,name:name.trim().slice(0,50),competence:bounded(competence,20,100,60),loyalty:70};
          const i=c.government.ministers.findIndex(x=>x.role===role);if(i>=0)c.government.ministers[i]=m;else c.government.ministers.push(m);
          log(m.name+" was appointed Minister of "+role+".");break;
        }
        case "diplomacy":{
          const {target,type}=value||{};fail(COUNTRIES[target]&&target!==code&&w.countries[target],"Invalid diplomatic target.");
          c.diplomacy.relations=c.diplomacy.relations||{};const other=w.countries[target],old=Number(c.diplomacy.relations[target]??0);
          if(type==="improve"){c.diplomacy.relations[target]=Math.min(100,old+5);other.diplomacy.relations[code]=Math.min(100,Number(other.diplomacy.relations[code]||0)+2);log("Diplomatic relations with "+other.name+" improved.");}
          else if(type==="trade"){c.diplomacy.agreements.push({type:"Trade proposal",partner:other.name,status:"Proposed",date});log("A trade agreement was proposed to "+other.name+".");}
          else if(type==="condemn"){c.diplomacy.relations[target]=Math.max(-100,old-8);c.diplomacy.standing=Math.max(0,c.diplomacy.standing-1);log("The government publicly condemned "+other.name+".");}
          else if(type==="alliance"){
            c.diplomacy.agreements=c.diplomacy.agreements||[];other.diplomacy.agreements=other.diplomacy.agreements||[];
            fail(!c.diplomacy.agreements.some(x=>x.type==="Strategic Alliance"&&x.partner===other.name&&x.status==="Active"),"A strategic alliance already exists with this country.");
            c.diplomacy.agreements.push({type:"Strategic Alliance",partner:other.name,status:"Active",date});
            other.diplomacy.agreements.push({type:"Strategic Alliance",partner:c.name,status:"Active",date});
            c.diplomacy.relations[target]=Math.min(100,old+20);other.diplomacy.relations=other.diplomacy.relations||{};other.diplomacy.relations[code]=Math.min(100,Number(other.diplomacy.relations[code]||0)+20);
            c.economy.trade=Math.min(100,c.economy.trade+3);other.economy.trade=Math.min(100,other.economy.trade+3);
            log("A strategic alliance was established with "+other.name+".");
            addWorldEvent(w,{category:"DIPLOMACY",importance:"critical",headline:c.name+" establishes a strategic alliance with "+other.name,description:"A bilateral strategic partnership has been recorded, strengthening diplomatic relations and trade between both countries."});
          }
          else if(type==="sanction"){
            other.diplomacy.sanctions=other.diplomacy.sanctions||[];
            fail(!other.diplomacy.sanctions.some(x=>x.from===c.name&&x.status==="Active"),"Your country already has active sanctions against this target.");
            other.diplomacy.sanctions.push({from:c.name,status:"Active",date,reason:"Government-imposed economic sanctions"});
            other.economy.trade=Math.max(0,other.economy.trade-10);c.diplomacy.relations[target]=Math.max(-100,old-15);
            c.diplomacy.standing=Math.max(0,c.diplomacy.standing-2);
            log("Economic sanctions were imposed on "+other.name+".");
            addWorldEvent(w,{category:"ECONOMIC SANCTIONS",importance:"critical",headline:c.name+" imposes economic sanctions on "+other.name,description:"Trade restrictions have been recorded in the simulation. "+other.name+"'s trade index has fallen and diplomatic tensions have increased."});
          }
          else throw new Error("Unknown diplomatic action.");break;
        }
        case "defence":{
          const amount=Number(value);fail(Number.isFinite(amount)&&amount>=5&&amount<=45,"Defence allocation must be between 5% and 45%.");
          c.defence.budget=amount;c.budget.defence=amount;log("Defence budget allocation updated.");break;
        }
        case "conscription":{
          const level=Number(value);fail([0,1,2].includes(level),"Invalid national service policy.");
          c.defence.conscription=level;log("National service policy changed.");break;
        }
        case "conflict":{
          const {target,objective,type}=value||{};fail(COUNTRIES[target]&&target!==code&&w.countries[target],"Invalid target.");
          fail(["limited","conquest"].includes(type),"Invalid conflict objective.");
          w.conflicts=w.conflicts||[];
          fail(!w.conflicts.some(x=>x.status==="active"&&((x.attacker===code&&x.target===target)||(x.attacker===target&&x.target===code))),"There is already an active conflict between these countries.");
          const opponent=w.countries[target],conflict={id:crypto.randomUUID(),attacker:code,target,objective:String(objective||"Political objective").slice(0,120),type,score:0,exhaustion:0,status:"active",started:date,advantage:"Contested"};
          c.wars=c.wars||[];opponent.wars=opponent.wars||[];
          c.wars.push({...conflict,side:"attacker"});opponent.wars.push({...conflict,side:"defender"});w.conflicts.unshift(conflict);
          addWorldEvent(w,{category:"WAR DECLARATION",importance:"critical",conflictId:conflict.id,headline:w.countries[code].name+" declares war on "+opponent.name,description:"Objective: "+conflict.objective+". The international community has been notified. The conflict is now active."});
          log("A conflict was declared against "+opponent.name+".");break;
        }
        case "resolveConflict":{
          const {conflictId,resolution}=value||{},conflict=(w.conflicts||[]).find(x=>x.id===conflictId);
          fail(conflict&&(conflict.attacker===code||conflict.target===code)&&conflict.status==="awaiting_decision","No conflict is awaiting a decision for your country.");
          fail(["withdraw","annex","ceasefire"].includes(resolution),"Invalid resolution.");
          if(resolution==="annex"){
            fail(conflict.attacker===code&&conflict.type==="conquest","Only the attacking country can approve annexation under a conquest objective.");
            const owner=w.ownership?.[conflict.target];if(owner&&w.players[owner])w.players[owner].country=null;
            w.ownership=w.ownership||{};w.ownership[conflict.target]=uid;
          }
          conflict.status=resolution==="annex"?"annexed":"ended";conflict.resolution=resolution;
          for(const participant of [conflict.attacker,conflict.target]){const local=(w.countries[participant]?.wars||[]).find(x=>x.id===conflict.id);if(local){local.status=conflict.status;local.resolution=resolution;}}
          addWorldEvent(w,{category:"CONFLICT OUTCOME",importance:"critical",conflictId:conflict.id,headline:"Conflict concluded: "+w.countries[conflict.attacker].name+" / "+w.countries[conflict.target].name,description:resolution==="annex"?w.countries[conflict.attacker].name+" has annexed "+w.countries[conflict.target].name+".":"The conflict has concluded with a "+resolution+" agreement."});
          log("Conflict with "+w.countries[conflict.target].name+" ended: "+resolution+".");break;
        }
        default: throw new Error("Unknown government action.");
      }
      tx.update(ref,{countries:w.countries,players:w.players,ownership:w.ownership,conflicts:w.conflicts||[],events:w.events||[],updatedAt:serverTimestamp()});
    });
    return {success:true};
  }

  async function advanceMonth(user) {
    const uid=user.uid, matchId=await getMatchId(uid);fail(matchId,"No active world.");
    const ref=doc(db,"matches",matchId);
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);fail(snap.exists(),"World not found.");
      const w=snap.data();fail(w.status==="open","World is unavailable.");
      fail(w.host===uid,"Only the world host can advance the month.");
      if(w.month>=12){w.month=1;w.year++;}else w.month++;
      for(const c of Object.values(w.countries)){
        const e=c.economy,p=c.politics,b=c.budget,d=c.development;
        const industry=c.government.ministers.find(x=>x.role==="Industry");
        const investment=(Number(b.education||0)+Number(b.healthcare||0)+Number(b.infrastructure||0)+Number(b.industry||0))/100;
        e.growth=0.15+investment*0.45+(Number(industry?.competence||60)-60)*0.003-Math.max(0,e.inflation-5)*0.025;
        e.gdp=Math.max(0.001,e.gdp*(1+e.growth/100));
        e.inflation=Math.max(0,e.inflation+(b.defence>30?0.08:-0.015)+(e.debt>120?0.025:0));
        e.unemployment=Math.max(0.1,e.unemployment-(d.industry/100)*0.08-(d.infrastructure/100)*0.04);
        const income=e.gdp*0.025,spending=e.gdp*investment*0.018;e.treasury+=income-spending;e.debt=Math.max(0,e.debt+(spending>income?0.25:-0.1));
        e.trade=Math.max(0,Math.min(100,e.trade+e.growth*0.1));
        for(const key of Object.keys(d))d[key]=Math.min(100,d[key]+Number(b[key]||0)*0.008);
        const reforms=c.government.reforms||[];
        for(const reform of reforms)if(reform.remaining>0){
          reform.remaining--;
          for(const [key,effect] of Object.entries(reform.effects||{})){if(key==="unemployment")e.unemployment=Math.max(0,e.unemployment+effect/12);else if(d[key]!==undefined)d[key]=Math.min(100,d[key]+effect/12);}
          e.growth+=Number(reform.growth||0)/12;p.approval+=Number(reform.approval||0)/12;
        }
        c.government.reforms=reforms.filter(x=>x.remaining>0);
        const defence=c.government.ministers.find(x=>x.role==="Defence");
        c.defence.leadership=bounded(defence?.competence,0,100,60);c.defence.readiness=bounded(c.defence.readiness+(c.defence.budget-15)*0.08,0,100);c.defence.manpower=100+c.defence.conscription*15;
        p.approval=bounded(p.approval+(e.growth>0.3?0.2:-0.2)-Math.max(0,e.inflation-5)*0.04,0,100);
        p.stability=bounded(p.stability+(p.approval-50)*0.015-Math.max(0,e.unemployment-10)*0.02,0,100);p.electionMonths--;
        const date=w.year+"-"+String(w.month).padStart(2,"0");
        if(p.electionMonths<=0){p.electionMonths=48;p.parliament=bounded(p.approval+Math.random()*10-5,10,95);p.approval=bounded(p.approval+(p.parliament-50)*0.08,0,100);c.activity.unshift({message:"A national election was held and parliamentary support was recalculated.",date});}
        c.activity.unshift({message:"Monthly economic and political simulation completed. Growth: "+Number(e.growth).toFixed(1)+"%.",date});c.activity=c.activity.slice(0,30);
      }
      w.conflicts=w.conflicts||[];
      for(const conflict of w.conflicts){
        if(conflict.status!=="active")continue;
        const a=w.countries[conflict.attacker],d=w.countries[conflict.target];if(!a||!d)continue;
        const ac=a.defence.readiness*.25+a.defence.morale*.2+a.defence.leadership*.15+a.politics.stability*.2+a.economy.gdp*.2;
        const dc=d.defence.readiness*.25+d.defence.morale*.2+d.defence.leadership*.15+d.politics.stability*.2+d.economy.gdp*.2;
        conflict.score=bounded(conflict.score+bounded((ac-dc)*.035,-8,8),-50,50);
        conflict.exhaustion+=2;
        conflict.advantage=conflict.score>=8?"Attacker advantage":conflict.score<=-8?"Defender advantage":"Contested";
        const attackerProgress=bounded(50+conflict.score,0,100);
        let updateHeadline="War update: "+a.name+" vs "+d.name;
        let updateDescription=conflict.advantage+". Abstract conflict progress: "+Math.round(attackerProgress)+"% attacker / "+Math.round(100-attackerProgress)+"% defender. War exhaustion: "+conflict.exhaustion+"/30.";
        if(conflict.score>=25){conflict.status="awaiting_decision";updateHeadline="Major breakthrough: "+a.name+" gains the advantage over "+d.name;updateDescription="The conflict has reached a decisive stage. Both governments have been notified and a political resolution is now required.";}
        else if(conflict.score<=-25||conflict.exhaustion>=30){conflict.status="ended";conflict.resolution="stalemate";updateHeadline="Conflict ends without a decisive victory";updateDescription="The conflict between "+a.name+" and "+d.name+" has ended in a stalemate after mounting exhaustion.";}
        for(const participant of [conflict.attacker,conflict.target]){const local=(w.countries[participant]?.wars||[]).find(x=>x.id===conflict.id);if(local){local.score=conflict.score;local.exhaustion=conflict.exhaustion;local.advantage=conflict.advantage;local.status=conflict.status;local.resolution=conflict.resolution||null;}}
        addWorldEvent(w,{category:conflict.status==="active"?"WAR UPDATE":"CONFLICT OUTCOME",importance:conflict.status==="active"?"normal":"critical",conflictId:conflict.id,headline:updateHeadline,description:updateDescription});
      }
      const date=w.year+"-"+String(w.month).padStart(2,"0");
      w.history.unshift({message:"The world advanced to "+w.month+"/"+w.year+".",date});w.history=w.history.slice(0,100);
      tx.update(ref,{year:w.year,month:w.month,countries:w.countries,conflicts:w.conflicts,events:w.events||[],history:w.history,lastAdvance:serverTimestamp(),updatedAt:serverTimestamp()});
    });
    return {success:true};
  }

  return {joinGame,chooseCountry,performAction,advanceMonth};
}

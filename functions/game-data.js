
const START_YEAR = 2026;

const COUNTRIES = {
  FRA: { name:"France", flag:"🇫🇷", leader:"President", system:"Semi-presidential republic", party:"Governing coalition", gdp:1.1, inflation:1.8, unemployment:7.5, debt:112, approval:48, stability:78, parliament:52, treasury:100, trade:65, electionCycle:60, relations:{DEU:75,GBR:55,USA:60,JOR:35,QAT:40} },
  DEU: { name:"Germany", flag:"🇩🇪", leader:"Chancellor", system:"Federal parliamentary republic", party:"Governing coalition", gdp:1.2, inflation:2.2, unemployment:5.9, debt:65, approval:51, stability:85, parliament:55, treasury:110, trade:80, electionCycle:48, relations:{FRA:75,GBR:60,USA:65,CHN:35} },
  USA: { name:"United States", flag:"🇺🇸", leader:"President", system:"Federal presidential republic", party:"Governing party", gdp:28, inflation:2.7, unemployment:4.2, debt:120, approval:48, stability:72, parliament:50, treasury:200, trade:100, electionCycle:48, midterm:true, relations:{GBR:80,FRA:60,DEU:65,JPN:75,CHN:-25,RUS:-45} },
  GBR: { name:"United Kingdom", flag:"🇬🇧", leader:"Prime Minister", system:"Parliamentary constitutional monarchy", party:"Governing party", gdp:3.5, inflation:2.5, unemployment:4.5, debt:100, approval:45, stability:75, parliament:52, treasury:90, trade:60, electionCycle:60, relations:{USA:80,FRA:55,DEU:60} },
  JOR: { name:"Jordan", flag:"🇯🇴", leader:"Prime Minister", system:"Constitutional monarchy", party:"Government", gdp:0.05, inflation:2.0, unemployment:21, debt:90, approval:55, stability:72, parliament:55, treasury:55, trade:35, electionCycle:48, relations:{QAT:65,PSE:70,SAU:60,USA:60,SYR:25,LBN:45} },
  QAT: { name:"Qatar", flag:"🇶🇦", leader:"Prime Minister", system:"Emirate", party:"Government", gdp:0.22, inflation:1.5, unemployment:0.2, debt:45, approval:75, stability:90, parliament:80, treasury:150, trade:85, electionCycle:60, relations:{JOR:65,USA:75,GBR:65,CHN:60} },
  PSE: { name:"Palestine", flag:"🇵🇸", leader:"President", system:"Presidential system", party:"Government", gdp:0.02, inflation:8, unemployment:25, debt:45, approval:42, stability:35, parliament:45, treasury:15, trade:15, electionCycle:48, relations:{JOR:70,QAT:75,LBN:55,SYR:50} },
  LBN: { name:"Lebanon", flag:"🇱🇧", leader:"President", system:"Confessional parliamentary republic", party:"National government", gdp:0.03, inflation:15, unemployment:11, debt:150, approval:30, stability:30, parliament:45, treasury:12, trade:20, electionCycle:48, relations:{JOR:45,SYR:35,PSE:55,QAT:45} },
  SYR: { name:"Syria", flag:"🇸🇾", leader:"President", system:"Transitional government", party:"Transitional administration", gdp:0.02, inflation:25, unemployment:20, debt:60, approval:35, stability:25, parliament:35, treasury:10, trade:12, electionCycle:48, relations:{JOR:25,LBN:35,PSE:50,QAT:45} },
  CHN: { name:"China", flag:"🇨🇳", leader:"President", system:"One-party socialist republic", party:"Communist Party", gdp:18, inflation:0.5, unemployment:5.1, debt:85, approval:75, stability:85, parliament:95, treasury:180, trade:95, electionCycle:60, relations:{USA:-25,DEU:35,JPN:-10,QAT:60} },
  RUS: { name:"Russia", flag:"🇷🇺", leader:"President", system:"Federal semi-presidential republic", party:"Governing party", gdp:2.2, inflation:8, unemployment:2.5, debt:20, approval:65, stability:65, parliament:75, treasury:80, trade:35, electionCycle:72, relations:{USA:-45,CHN:65,DEU:-20} },
  JPN: { name:"Japan", flag:"🇯🇵", leader:"Prime Minister", system:"Parliamentary constitutional monarchy", party:"Governing coalition", gdp:4.2, inflation:2.5, unemployment:2.6, debt:250, approval:48, stability:82, parliament:55, treasury:95, trade:80, electionCycle:48, relations:{USA:75,CHN:-10,DEU:60} },
  IND: { name:"India", flag:"🇮🇳", leader:"Prime Minister", system:"Federal parliamentary republic", party:"Governing party", gdp:3.9, inflation:4.5, unemployment:7.5, debt:82, approval:60, stability:72, parliament:55, treasury:90, trade:65, electionCycle:60, relations:{USA:55,CHN:-25,JPN:65} },
  TUR: { name:"Turkey", flag:"🇹🇷", leader:"President", system:"Presidential republic", party:"Governing coalition", gdp:1.1, inflation:35, unemployment:9, debt:30, approval:42, stability:60, parliament:52, treasury:50, trade:55, electionCycle:60, relations:{DEU:45,JPN:35,QAT:65,SYR:30} },
  BRA: { name:"Brazil", flag:"🇧🇷", leader:"President", system:"Federal presidential republic", party:"Governing coalition", gdp:2.2, inflation:4.5, unemployment:7, debt:85, approval:50, stability:65, parliament:50, treasury:65, trade:60, electionCycle:48, relations:{USA:50,CHN:65,DEU:50} },
  CAN: { name:"Canada", flag:"🇨🇦", leader:"Prime Minister", system:"Federal parliamentary democracy", party:"Governing party", gdp:2.1, inflation:2.1, unemployment:6.5, debt:105, approval:48, stability:82, parliament:52, treasury:85, trade:75, electionCycle:48, relations:{USA:85,GBR:70,FRA:65,JPN:60} },
  SAU: { name:"Saudi Arabia", flag:"🇸🇦", leader:"Crown Prince / Prime Minister", system:"Monarchy", party:"Government", gdp:1.1, inflation:2, unemployment:3.5, debt:30, approval:72, stability:82, parliament:85, treasury:120, trade:75, electionCycle:60, relations:{JOR:60,QAT:50,USA:60,CHN:65} }

};

// Additional playable countries. Baseline values are balanced starting estimates.
const ADDITIONAL_COUNTRIES = [["ALB","Albania"],["DZA","Algeria"],["AGO","Angola"],["ARG","Argentina"],["ARM","Armenia"],["AUS","Australia"],["AUT","Austria"],["AZE","Azerbaijan"],["BHR","Bahrain"],["BGD","Bangladesh"],["BEL","Belgium"],["BOL","Bolivia"],["BIH","Bosnia and Herzegovina"],["BWA","Botswana"],["BGR","Bulgaria"],["KHM","Cambodia"],["CMR","Cameroon"],["CHL","Chile"],["COL","Colombia"],["CRI","Costa Rica"],["HRV","Croatia"],["CUB","Cuba"],["CYP","Cyprus"],["CZE","Czechia"],["DNK","Denmark"],["DOM","Dominican Republic"],["ECU","Ecuador"],["EGY","Egypt"],["ETH","Ethiopia"],["FIN","Finland"],["GHA","Ghana"],["GRC","Greece"],["HUN","Hungary"],["ISL","Iceland"],["IDN","Indonesia"],["IRN","Iran"],["IRQ","Iraq"],["IRL","Ireland"],["ISR","Israel"],["ITA","Italy"],["KAZ","Kazakhstan"],["KEN","Kenya"],["KWT","Kuwait"],["MYS","Malaysia"],["MEX","Mexico"],["MAR","Morocco"],["NPL","Nepal"],["NLD","Netherlands"],["NZL","New Zealand"],["NGA","Nigeria"],["NOR","Norway"],["OMN","Oman"],["PAK","Pakistan"],["PER","Peru"],["PHL","Philippines"],["POL","Poland"],["PRT","Portugal"],["ROU","Romania"],["SEN","Senegal"],["SRB","Serbia"],["SGP","Singapore"],["ZAF","South Africa"],["KOR","South Korea"],["ESP","Spain"],["LKA","Sri Lanka"],["SDN","Sudan"],["SWE","Sweden"],["CHE","Switzerland"],["THA","Thailand"],["TUN","Tunisia"],["UKR","Ukraine"],["ARE","United Arab Emirates"],["URY","Uruguay"],["UZB","Uzbekistan"],["VEN","Venezuela"],["VNM","Vietnam"],["YEM","Yemen"],["ZMB","Zambia"],["ZWE","Zimbabwe"],["AFG","Afghanistan"]];

const countryFlag = code => String.fromCodePoint(
  ...code.slice(0, 2).split("").map(char => 127397 + char.charCodeAt(0))
);

for (const [code, name] of ADDITIONAL_COUNTRIES) {
  COUNTRIES[code] = {
    name,
    flag: countryFlag(code),
    leader: "Head of Government",
    system: "Republic",
    party: "Governing administration",
    gdp: 0.15,
    inflation: 3,
    unemployment: 7,
    debt: 65,
    approval: 50,
    stability: 65,
    parliament: 50,
    treasury: 60,
    trade: 45,
    electionCycle: 48,
    relations: {}
  };
}

const MINISTER_ROLES = [
  "Finance", "Foreign Affairs", "Defence", "Interior",
  "Education", "Health", "Industry", "Infrastructure"
];

const INITIAL_MINISTERS = MINISTER_ROLES.slice(0, 6).map((role, i) => ({
  role,
  name: ["Alex Morgan","Samira Hassan","Daniel Reed","Omar Khalil","Maya Laurent","James Wilson"][i],
  competence: 65 + i * 3,
  loyalty: 70 + i * 2
}));

const POLICY_DATA = {
  education: {
    name:"National Education Reform",
    description:"Modernise schools, revise curricula, expand technical education and improve teacher training.",
    cost:12, duration:12, growth:0.35, approval:2,
    effects:{education:8, unemployment:-0.3},
    benefits:["Improves education quality","Can improve long-term productivity","May reduce skills shortages"],
    risks:["Requires sustained public funding","Implementation may face resistance"]
  },
  healthcare: {
    name:"Healthcare Modernisation",
    description:"Invest in hospitals, primary care, medical equipment and healthcare workforce development.",
    cost:14, duration:12, growth:0.15, approval:2,
    effects:{healthcare:10},
    benefits:["Improves access to healthcare","Can improve workforce productivity"],
    risks:["High recurring costs","Staff shortages may delay results"]
  },
  infrastructure: {
    name:"National Infrastructure Programme",
    description:"Upgrade transport, utilities, logistics and public infrastructure.",
    cost:18, duration:18, growth:0.6, approval:1,
    effects:{infrastructure:12, unemployment:-0.4},
    benefits:["Supports construction and investment","Improves national connectivity"],
    risks:["Large upfront expenditure","Project delays and cost overruns"]
  },
  industry: {
    name:"Industrial Development Strategy",
    description:"Support advanced manufacturing, research, exports and domestic supply chains.",
    cost:16, duration:18, growth:0.7, approval:1,
    effects:{industry:12, unemployment:-0.5},
    benefits:["Can diversify the economy","May create skilled employment"],
    risks:["Requires skilled workers and investment","Some projects may not be commercially viable"]
  },
  welfare: {
    name:"Household Cost-of-Living Support",
    description:"Introduce targeted support for lower-income households facing high living costs.",
    cost:13, duration:6, growth:-0.05, approval:3,
    effects:{},
    benefits:["Provides immediate household relief","May reduce social pressure"],
    risks:["Increases public expenditure","Poor targeting can waste resources"]
  },
  tax: {
    name:"Tax System Reform",
    description:"Simplify tax administration and revise selected tax rates and exemptions.",
    cost:5, duration:9, growth:0.2, approval:-1,
    effects:{},
    benefits:["May improve revenue collection","Can reduce administrative complexity"],
    risks:["Some groups may face higher costs","Revenue effects are uncertain"]
  }
};

const EVENT_TEMPLATES = [
  {
    category:"Economy", title:"Unexpected rise in energy prices",
    description:"International energy prices have increased. Businesses warn that production and transport costs may rise.",
    choices:[
      {label:"Provide temporary targeted support", description:"Help the most affected households and businesses. This costs public money but may limit social pressure.", effects:{treasury:-5, approval:2, inflation:0.1}},
      {label:"Allow prices to adjust", description:"Avoid new public spending and allow the market to respond. Households may face higher costs.", effects:{approval:-2, inflation:0.4, debt:-0.2}},
      {label:"Introduce temporary price controls", description:"Limit selected price increases. This may provide short-term relief but risks shortages and market distortions.", effects:{approval:1, inflation:-0.2, growth:-0.2}}
    ]
  },
  {
    category:"Politics", title:"Opposition challenges government legislation",
    description:"Opposition parties are organising against a major government proposal. Parliamentary support may become uncertain.",
    choices:[
      {label:"Negotiate amendments", description:"Make compromises to secure wider parliamentary support.", effects:{approval:1, parliament:3, stability:1}},
      {label:"Proceed without compromise", description:"Keep the original proposal. This may satisfy supporters but risks a parliamentary defeat.", effects:{approval:-1, parliament:-3, stability:-2}},
      {label:"Delay the legislation", description:"Pause the proposal and seek further consultation.", effects:{approval:0, parliament:1, stability:1}}
    ]
  },
  {
    category:"Diplomacy", title:"Regional diplomatic dispute",
    description:"A diplomatic disagreement between regional governments is creating uncertainty. Your government is being asked to respond.",
    choices:[
      {label:"Offer to mediate", description:"Attempt to bring the parties into negotiations. This may improve your diplomatic standing.", effects:{standing:2, approval:1}},
      {label:"Publicly support one side", description:"Take a clear diplomatic position. Relations with the other side may deteriorate.", effects:{standing:-1, approval:1}},
      {label:"Remain neutral", description:"Avoid immediate involvement. This limits exposure but may disappoint partners.", effects:{standing:0, approval:0}}
    ]
  },
  {
    category:"Society", title:"Public sector wage dispute",
    description:"Public sector workers are demanding improved pay and conditions. Unions are considering industrial action.",
    choices:[
      {label:"Accept a negotiated pay increase", description:"Agree to a pay settlement. This may ease tensions but increases expenditure.", effects:{treasury:-6, approval:2, stability:2}},
      {label:"Offer non-pay improvements", description:"Negotiate improved conditions and training instead of a large pay rise.", effects:{treasury:-2, approval:1, stability:1}},
      {label:"Reject the demands", description:"Refuse the proposed settlement. This protects the budget but risks prolonged disruption.", effects:{approval:-3, stability:-3}}
    ]
  },
  {
    category:"Trade", title:"Major export market opportunity",
    description:"A trading partner has proposed negotiations to expand market access for selected domestic industries.",
    choices:[
      {label:"Begin formal negotiations", description:"Commit diplomatic and administrative resources to explore an agreement.", effects:{trade:3, standing:1, treasury:-1}},
      {label:"Offer broad tariff reductions", description:"Pursue a more ambitious opening of trade. Domestic producers may face stronger competition.", effects:{trade:5, growth:0.2, approval:-1}},
      {label:"Decline for now", description:"Protect existing arrangements and avoid new commitments.", effects:{trade:-1, approval:0}}
    ]
  },
  {
    category:"Environment", title:"Severe weather damages infrastructure",
    description:"Extreme weather has damaged public infrastructure and disrupted some local services.",
    choices:[
      {label:"Fund emergency repairs", description:"Allocate emergency funding to restore services quickly.", effects:{treasury:-7, approval:2, stability:1}},
      {label:"Use existing contingency funds", description:"Redirect existing funds. Other planned projects may be delayed.", effects:{treasury:-3, growth:-0.1, approval:1}},
      {label:"Phase repairs over time", description:"Limit immediate expenditure but accept a slower recovery.", effects:{approval:-2, growth:-0.2}}
    ]
  }
];

module.exports = { START_YEAR, COUNTRIES, MINISTER_ROLES, INITIAL_MINISTERS, POLICY_DATA, EVENT_TEMPLATES };

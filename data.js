
export const START_YEAR = 2026;

export const COUNTRIES = {
  France: {
    flag:"🇫🇷",
    leader:"President",
    system:"Semi-presidential republic",
    party:"National Unity Coalition",
    gdp:1.1,
    inflation:1.8,
    unemployment:7.5,
    approval:54,
    debt:112,
    budgetBalance:-5.5,
    treasury:100,
    trade:0.5,
    stability:82,
    parliament:56,
    electionCycle:60,
    midterm:false,
    relations:{Germany:88,UK:82,USA:82,China:50,Russia:15,Jordan:70,Qatar:70,Palestine:75,Lebanon:65,Syria:30}
  },

  Germany: {
    flag:"🇩🇪",
    leader:"Chancellor",
    system:"Federal parliamentary republic",
    party:"Federal Coalition",
    gdp:0.8,
    inflation:2,
    unemployment:6,
    approval:57,
    debt:65,
    budgetBalance:-2.5,
    treasury:100,
    trade:5,
    stability:90,
    parliament:58,
    electionCycle:48,
    midterm:false,
    relations:{France:88,UK:80,USA:85,China:50,Russia:15,Jordan:65,Qatar:70,Palestine:65,Lebanon:60,Syria:25}
  },

  "United States": {
    flag:"🇺🇸",
    leader:"President",
    system:"Federal presidential republic",
    party:"Governing Party",
    gdp:2.1,
    inflation:2.5,
    unemployment:4.2,
    approval:52,
    debt:120,
    budgetBalance:-6,
    treasury:100,
    trade:-2,
    stability:82,
    parliament:52,
    electionCycle:48,
    midterm:true,
    relations:{France:82,Germany:85,UK:92,China:30,Russia:12,Jordan:75,Qatar:75,Palestine:40,Lebanon:55,Syria:20}
  },

  "United Kingdom": {
    flag:"🇬🇧",
    leader:"Prime Minister",
    system:"Parliamentary constitutional monarchy",
    party:"Governing Parliamentary Party",
    gdp:1.2,
    inflation:2.5,
    unemployment:4.5,
    approval:48,
    debt:100,
    budgetBalance:-4,
    treasury:100,
    trade:-1,
    stability:85,
    parliament:55,
    electionCycle:60,
    midterm:false,
    relations:{France:82,Germany:80,USA:92,China:45,Russia:10,Jordan:70,Qatar:75,Palestine:55,Lebanon:55,Syria:20}
  },

  Jordan: {
    flag:"🇯🇴",
    leader:"Prime Minister",
    system:"Constitutional monarchy",
    party:"National Government",
    gdp:2.5,
    inflation:2,
    unemployment:21,
    approval:56,
    debt:90,
    budgetBalance:-5,
    treasury:100,
    trade:-8,
    stability:77,
    parliament:55,
    electionCycle:48,
    midterm:false,
    relations:{France:70,Germany:65,USA:80,UK:75,China:70,Russia:45,Qatar:85,Palestine:95,Lebanon:80,Syria:60}
  },

  Qatar: {
    flag:"🇶🇦",
    leader:"Emir",
    system:"Monarchy",
    party:"Royal Government",
    gdp:2.8,
    inflation:1.8,
    unemployment:0.2,
    approval:80,
    debt:45,
    budgetBalance:5,
    treasury:100,
    trade:20,
    stability:94,
    parliament:80,
    electionCycle:0,
    midterm:false,
    relations:{France:70,Germany:70,USA:85,UK:80,China:90,Russia:65,Jordan:85,Palestine:98,Lebanon:85,Syria:65}
  },

  Palestine: {
    flag:"🇵🇸",
    leader:"President",
    system:"Presidential republic",
    party:"National Administration",
    gdp:1,
    inflation:3,
    unemployment:25,
    approval:55,
    debt:70,
    budgetBalance:-7,
    treasury:30,
    trade:-15,
    stability:35,
    parliament:45,
    electionCycle:48,
    midterm:false,
    relations:{France:75,Germany:65,USA:35,UK:55,China:75,Russia:65,Jordan:95,Qatar:98,Lebanon:85,Syria:70}
  },

  Lebanon: {
    flag:"🇱🇧",
    leader:"Prime Minister",
    system:"Parliamentary republic",
    party:"National Coalition",
    gdp:-1,
    inflation:15,
    unemployment:15,
    approval:28,
    debt:150,
    budgetBalance:-8,
    treasury:25,
    trade:-10,
    stability:30,
    parliament:45,
    electionCycle:48,
    midterm:false,
    relations:{France:70,Germany:65,USA:45,UK:55,China:65,Russia:55,Jordan:80,Qatar:85,Palestine:85,Syria:45}
  },

  Syria: {
    flag:"🇸🇾",
    leader:"Head of State",
    system:"Transitional republic",
    party:"Transitional Administration",
    gdp:1,
    inflation:12,
    unemployment:20,
    approval:40,
    debt:90,
    budgetBalance:-8,
    treasury:20,
    trade:-12,
    stability:28,
    parliament:40,
    electionCycle:48,
    midterm:false,
    relations:{France:30,Germany:30,USA:25,UK:30,China:65,Russia:65,Jordan:60,Qatar:65,Palestine:70,Lebanon:55}
  },

  China: {
    flag:"🇨🇳",
    leader:"President",
    system:"One-party socialist republic",
    party:"Communist Party",
    gdp:4.5,
    inflation:1,
    unemployment:5,
    approval:75,
    debt:85,
    budgetBalance:-3,
    treasury:100,
    trade:3,
    stability:92,
    parliament:90,
    electionCycle:60,
    midterm:false,
    relations:{France:50,Germany:50,USA:30,UK:45,Russia:90,Jordan:70,Qatar:90,Palestine:85,Lebanon:65,Syria:65}
  },

  Russia: {
    flag:"🇷🇺",
    leader:"President",
    system:"Federal presidential republic",
    party:"Governing Party",
    gdp:1.5,
    inflation:7,
    unemployment:3,
    approval:65,
    debt:20,
    budgetBalance:-2,
    treasury:100,
    trade:2,
    stability:72,
    parliament:75,
    electionCycle:72,
    midterm:false,
    relations:{France:15,Germany:15,USA:12,UK:10,China:90,Jordan:45,Qatar:65,Palestine:65,Lebanon:55,Syria:65}
  },

  Japan: {
    flag:"🇯🇵",
    leader:"Prime Minister",
    system:"Parliamentary constitutional monarchy",
    party:"Governing Coalition",
    gdp:1,
    inflation:2.5,
    unemployment:2.5,
    approval:55,
    debt:250,
    budgetBalance:-5,
    treasury:100,
    trade:2,
    stability:95,
    parliament:58,
    electionCycle:48,
    midterm:false,
    relations:{France:80,Germany:80,USA:90,UK:85,China:45,Russia:25,Qatar:65,Jordan:65,Palestine:55,Lebanon:55,Syria:20}
  },

  India: {
    flag:"🇮🇳",
    leader:"Prime Minister",
    system:"Federal parliamentary republic",
    party:"Governing Coalition",
    gdp:6.5,
    inflation:4,
    unemployment:7,
    approval:65,
    debt:80,
    budgetBalance:-5,
    treasury:100,
    trade:-2,
    stability:75,
    parliament:55,
    electionCycle:60,
    midterm:false,
    relations:{France:75,Germany:70,USA:75,UK:75,China:30,Russia:75,Qatar:80,Jordan:65,Palestine:65,Lebanon:55,Syria:45}
  },

  Turkey: {
    flag:"🇹🇷",
    leader:"President",
    system:"Presidential republic",
    party:"Governing Party",
    gdp:3,
    inflation:25,
    unemployment:9,
    approval:48,
    debt:30,
    budgetBalance:-4,
    treasury:100,
    trade:-3,
    stability:70,
    parliament:52,
    electionCycle:60,
    midterm:false,
    relations:{France:45,Germany:55,USA:65,UK:65,China:70,Russia:65,Qatar:85,Jordan:65,Palestine:90,Lebanon:65,Syria:60}
  },

  Brazil: {
    flag:"🇧🇷",
    leader:"President",
    system:"Federal presidential republic",
    party:"Governing Coalition",
    gdp:2,
    inflation:4,
    unemployment:7,
    approval:55,
    debt:85,
    budgetBalance:-5,
    treasury:100,
    trade:2,
    stability:75,
    parliament:50,
    electionCycle:48,
    midterm:false,
    relations:{France:75,Germany:75,USA:70,UK:65,China:90,Russia:65,Qatar:65,Jordan:60,Palestine:85,Lebanon:55,Syria:45}
  },

  Canada: {
    flag:"🇨🇦",
    leader:"Prime Minister",
    system:"Federal parliamentary democracy",
    party:"Governing Party",
    gdp:1.5,
    inflation:2,
    unemployment:6.5,
    approval:55,
    debt:105,
    budgetBalance:-2,
    treasury:100,
    trade:-1,
    stability:95,
    parliament:55,
    electionCycle:48,
    midterm:false,
    relations:{France:85,Germany:85,USA:95,UK:90,China:40,Russia:10,Qatar:70,Jordan:70,Palestine:65,Lebanon:65,Syria:20}
  }
};

export const MINISTER_ROLES = [
  "Finance",
  "Foreign Affairs",
  "Defence",
  "Interior",
  "Economy",
  "Education",
  "Health",
  "Energy"
];

export const INITIAL_MINISTERS = [
  {role:"Finance",name:"Alex Morgan",loyalty:75,competence:78},
  {role:"Foreign Affairs",name:"Daniel Laurent",loyalty:80,competence:85},
  {role:"Defence",name:"James Carter",loyalty:72,competence:82},
  {role:"Interior",name:"Sarah Williams",loyalty:85,competence:75},
  {role:"Economy",name:"Michael Reed",loyalty:78,competence:80},
  {role:"Education",name:"Emily Clarke",loyalty:88,competence:82},
  {role:"Health",name:"Thomas Bennett",loyalty:80,competence:77},
  {role:"Energy",name:"Robert Hayes",loyalty:70,competence:85}
];

export const POLICY_DATA = {
  infrastructure:{
    title:"Infrastructure programme",
    description:"A national programme for transport, utilities and public infrastructure.",
    cost:3,
    approval:2,
    growth:0.12,
    employment:-0.12,
    debt:0.5
  },
  education:{
    title:"Education reform",
    description:"Increase education investment, improve training and develop universities.",
    cost:2,
    approval:3,
    growth:0.04,
    employment:-0.04,
    debt:0.25
  },
  healthcare:{
    title:"Healthcare reform",
    description:"Expand healthcare access and improve hospital capacity.",
    cost:2,
    approval:3,
    growth:0.01,
    employment:-0.05,
    debt:0.3
  },
  industry:{
    title:"Industrial development programme",
    description:"Support domestic manufacturing, industrial research and exports.",
    cost:3,
    approval:2,
    growth:0.18,
    employment:-0.15,
    debt:0.4
  }
};

// Events are templates. Their occurrence and effects will
// be expanded in later development batches.

export const EVENT_TEMPLATES = [
  {
    id:"energy",
    category:"ECONOMY",
    title:"International energy price shock",
    description:"International energy prices rise sharply, creating pressure on households and businesses.",
    choices:[
      {name:"Introduce household energy subsidies",approval:3,inflation:-0.2,debt:0.8},
      {name:"Allow market prices to adjust",approval:-2,gdp:0.1,debt:-0.2},
      {name:"Accelerate domestic energy investment",approval:2,gdp:0.1,debt:0.6}
    ]
  },
  {
    id:"protest",
    category:"DOMESTIC POLITICS",
    title:"Nationwide public demonstrations",
    description:"A major policy controversy triggers demonstrations in several cities.",
    choices:[
      {name:"Open negotiations with demonstrators",approval:2,stability:2},
      {name:"Announce policy concessions",approval:3,debt:0.3},
      {name:"Maintain the government's position",approval:-3,stability:-2}
    ]
  },
  {
    id:"trade",
    category:"INTERNATIONAL",
    title:"Major trade negotiations",
    description:"A trading partner offers a new economic agreement.",
    choices:[
      {name:"Accept the agreement",gdp:0.2,approval:1},
      {name:"Demand better terms",approval:0},
      {name:"Reject the agreement",gdp:-0.1,approval:-1}
    ]
  },
  {
    id:"corruption",
    category:"GOVERNMENT",
    title:"Minister faces corruption allegations",
    description:"Investigative reporting raises serious allegations involving a senior minister.",
    choices:[
      {name:"Launch an independent investigation",approval:2,stability:1},
      {name:"Dismiss the minister immediately",approval:1,stability:-1},
      {name:"Defend the minister",approval:-4,stability:-2}
    ]
  },
  {
    id:"recession",
    category:"ECONOMY",
    title:"International economic slowdown",
    description:"Weak international demand begins affecting exports and business confidence.",
    choices:[
      {name:"Introduce a temporary stimulus package",gdp:0.3,debt:1,approval:2},
      {name:"Reduce public spending",gdp:-0.1,debt:-0.5,approval:-2},
      {name:"Maintain the current budget",gdp:-0.2}
    ]
  },
  {
    id:"diplomatic",
    category:"DIPLOMACY",
    title:"Diplomatic dispute",
    description:"A public disagreement with an important international partner creates tension.",
    choices:[
      {name:"Seek diplomatic reconciliation",approval:1},
      {name:"Issue a formal protest",approval:0},
      {name:"Suspend bilateral cooperation",approval:-1}
    ]
  }
];

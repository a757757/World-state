
const GEOJSON_URL = "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

let map;
let geoLayer;
let selectedCountry = null;
let mapGameState = null;
let changedTerritories = new Set();
let countryFeatures = [];

const countryAliases = {
  "United States of America":"USA",
  "United Kingdom":"GBR",
  "France":"FRA",
  "Germany":"DEU",
  "Jordan":"JOR",
  "Qatar":"QAT",
  "Palestine":"PSE",
  "Lebanon":"LBN",
  "Syria":"SYR",
  "China":"CHN",
  "Russia":"RUS",
  "Japan":"JPN",
  "India":"IND",
  "Turkey":"TUR",
  "Brazil":"BRA",
  "Canada":"CAN",
  "Saudi Arabia":"SAU"
};

function getFeatureCode(feature) {
  const props = feature.properties || {};
  return props.ISO_A3 || props.ADM0_A3 || props.iso_a3 ||
    countryAliases[props.ADMIN] || countryAliases[props.name] || null;
}

export async function initialiseMap(game, onSelect) {
  mapGameState = game;

  const container = document.getElementById("worldMap");
  if (!container || !window.L) return;

  if (map) {
    map.remove();
    map = null;
  }

  map = L.map("worldMap", {
    zoomControl:true,
    minZoom:2,
    maxZoom:9,
    worldCopyJump:true
  }).setView([20, 0], 2);

  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png", {
    attribution:'&copy; OpenStreetMap &copy; CARTO',
    subdomains:"abcd",
    maxZoom:19
  }).addTo(map);

  try {
    const response = await fetch(GEOJSON_URL);
    if (!response.ok) throw new Error("Map data unavailable");

    const geojson = await response.json();
    countryFeatures = geojson.features || [];

    geoLayer = L.geoJSON(geojson, {
      style:featureStyle,
      onEachFeature:(feature, layer) => {
        const code = getFeatureCode(feature);
        const name = feature.properties?.ADMIN || feature.properties?.name || code || "Unknown";

        layer.bindTooltip(name, {sticky:true});

        layer.on("click", () => {
          if (!code) return;
          selectedCountry = code;
          showMapCountry(code, name);
          if (typeof onSelect === "function") onSelect(code, name);
          refreshMapStyles();
        });
      }
    }).addTo(map);

    refreshMapStyles();
    showMapCountry(game.countryCode, game.countryName);
  } catch (error) {
    console.error(error);
    document.getElementById("mapCountryInfo").textContent =
      "The map data could not be loaded. Check your internet connection and refresh.";
  }

  document.getElementById("worldViewBtn")?.addEventListener("click", () => {
    setActiveMapButton("worldViewBtn");
    map.setView([20,0],2);
  });

  document.getElementById("regionalViewBtn")?.addEventListener("click", () => {
    setActiveMapButton("regionalViewBtn");
    zoomToCountry(game.countryCode, 4);
  });

  document.getElementById("nationalViewBtn")?.addEventListener("click", () => {
    setActiveMapButton("nationalViewBtn");
    zoomToCountry(game.countryCode, 6);
  });
}

function featureStyle(feature) {
  const code = getFeatureCode(feature);
  const isSelected = code === mapGameState?.countryCode;
  const changed = changedTerritories.has(code);

  return {
    color: changed ? "#ff697b" : isSelected ? "#54d6b0" : "#71849c",
    weight: isSelected ? 2 : 0.8,
    fillColor: changed ? "#a84258" : isSelected ? "#237c69" : "#25374a",
    fillOpacity:0.78
  };
}

function refreshMapStyles() {
  if (!geoLayer) return;
  geoLayer.setStyle(featureStyle);
}

function setActiveMapButton(id) {
  ["worldViewBtn","regionalViewBtn","nationalViewBtn"].forEach(buttonId => {
    document.getElementById(buttonId)?.classList.toggle("active", buttonId === id);
  });
}

function zoomToCountry(code, zoom) {
  if (!map || !geoLayer) return;

  let target = null;

  geoLayer.eachLayer(layer => {
    if (getFeatureCode(layer.feature) === code) target = layer;
  });

  if (target) {
    map.fitBounds(target.getBounds(), {padding:[30,30], maxZoom:zoom});
  }
}

function showMapCountry(code, name) {
  const isOwnCountry = mapGameState?.countryCode === code;
  const stats = isOwnCountry ? mapGameState : null;

  document.getElementById("mapCountryName").textContent =
    stats?.countryName || name || code;

  document.getElementById("mapCountryInfo").textContent = isOwnCountry
    ? "This is your country. Its national policies, economic conditions and diplomatic decisions are simulated."
    : changedTerritories.has(code)
      ? "This country has been marked as affected by a simulated conflict."
      : "Foreign country selected. Your actions may affect diplomatic relations, trade and international developments.";

  document.getElementById("mapCountryStats").innerHTML = stats
    ? `<p>Approval: ${stats.politics.approval.toFixed(1)}%</p>
       <p>Stability: ${stats.politics.stability.toFixed(1)}/100</p>
       <p>GDP index: ${stats.economy.gdp.toFixed(2)}</p>`
    : `<p>Country code: ${code}</p>
       <p>Use diplomacy or the War tab to make decisions involving this country.</p>`;
}

export function updateMapGameState(game) {
  mapGameState = game;
  refreshMapStyles();

  if (game) showMapCountry(game.countryCode, game.countryName);
}

export function markTerritorialChange(code, description) {
  changedTerritories.add(code);
  refreshMapStyles();

  const log = document.getElementById("territoryLog");
  if (log) {
    const item = document.createElement("p");
    item.textContent = description;
    log.prepend(item);
  }
}

export function getMapInstance() {
  return map;
}


const GEOJSON_URL = "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

let map;
let geoLayer;
let selectedCountry = null;
let mapGameState = null;
let changedTerritories = new Set();
let countryFeatures = [];

const countryAliases = {
  "United States of America": "USA",
  "United Kingdom": "GBR",
  "France": "FRA",
  "Germany": "DEU",
  "Jordan": "JOR",
  "Qatar": "QAT",
  "Palestine": "PSE",
  "Lebanon": "LBN",
  "Syria": "SYR",
  "China": "CHN",
  "Russia": "RUS",
  "Japan": "JPN",
  "India": "IND",
  "Turkey": "TUR",
  "Brazil": "BRA",
  "Canada": "CAN",
  "Saudi Arabia": "SAU"
};

function getFeatureCode(feature) {
  const props = feature.properties || {};

  return props.ISO_A3 ||
    props.ADM0_A3 ||
    props.iso_a3 ||
    countryAliases[props.ADMIN] ||
    countryAliases[props.name] ||
    null;
}

function isAnnexed(code) {
  return (mapGameState?.territories?.annexed || []).includes(code);
}

function isOwnTerritory(code) {
  return code === mapGameState?.countryCode || isAnnexed(code);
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
    zoomControl: true,
    minZoom: 2,
    maxZoom: 9,
    worldCopyJump: true
  }).setView([20, 0], 2);

  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png", {
    attribution: "&copy; OpenStreetMap &copy; CARTO",
    subdomains: "abcd",
    maxZoom: 19
  }).addTo(map);

  try {
    const response = await fetch(GEOJSON_URL);
    if (!response.ok) throw new Error("Map data unavailable");

    const geojson = await response.json();
    countryFeatures = geojson.features || [];

    geoLayer = L.geoJSON(geojson, {
      style: featureStyle,

      onEachFeature: (feature, layer) => {
        const code = getFeatureCode(feature);
        const name = feature.properties?.ADMIN ||
          feature.properties?.name ||
          code ||
          "Unknown";

        layer.bindTooltip(name, { sticky: true });

        layer.on("click", () => {
          if (!code) return;

          selectedCountry = code;
          showMapCountry(code, name);

          if (typeof onSelect === "function") {
            onSelect(code, name);
          }

          refreshMapStyles();
        });
      }
    }).addTo(map);

    refreshMapStyles();
    showMapCountry(game.countryCode, game.countryName);
  } catch (error) {
    console.error(error);

    const info = document.getElementById("mapCountryInfo");
    if (info) {
      info.textContent =
        "The map data could not be loaded. Check your internet connection and refresh.";
    }
  }

  document.getElementById("worldViewBtn")?.addEventListener("click", () => {
    setActiveMapButton("worldViewBtn");
    map.setView([20, 0], 2);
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
  const isSelected = code === selectedCountry;
  const isPlayerCountry = code === mapGameState?.countryCode;
  const annexed = isAnnexed(code);
  const changed = changedTerritories.has(code);

  let fillColor = "#25374a";
  let borderColor = "#71849c";
  let weight = 0.8;

  if (isPlayerCountry) {
    fillColor = "#237c69";
    borderColor = "#54d6b0";
    weight = 2;
  } else if (annexed) {
    fillColor = "#376f91";
    borderColor = "#76c7f2";
    weight = 1.6;
  } else if (changed) {
    fillColor = "#a84258";
    borderColor = "#ff697b";
    weight = 1.2;
  }

  if (isSelected) {
    weight = 2.5;
  }

  return {
    color: borderColor,
    weight,
    fillColor,
    fillOpacity: 0.82
  };
}

function refreshMapStyles() {
  if (!geoLayer) return;

  geoLayer.setStyle(featureStyle);
}

function setActiveMapButton(id) {
  ["worldViewBtn", "regionalViewBtn", "nationalViewBtn"].forEach(buttonId => {
    document.getElementById(buttonId)?.classList.toggle(
      "active",
      buttonId === id
    );
  });
}

function zoomToCountry(code, zoom) {
  if (!map || !geoLayer) return;

  let target = null;

  geoLayer.eachLayer(layer => {
    if (getFeatureCode(layer.feature) === code) {
      target = layer;
    }
  });

  if (target) {
    map.fitBounds(target.getBounds(), {
      padding: [30, 30],
      maxZoom: zoom
    });
  }
}

function showMapCountry(code, name) {
  const isOwnCountry = code === mapGameState?.countryCode;
  const annexed = isAnnexed(code);
  const stats = isOwnCountry ? mapGameState : null;

  const nameElement = document.getElementById("mapCountryName");
  const infoElement = document.getElementById("mapCountryInfo");
  const statsElement = document.getElementById("mapCountryStats");

  if (nameElement) {
    nameElement.textContent = stats?.countryName || name || code;
  }

  if (!infoElement || !statsElement) return;

  if (isOwnCountry) {
    infoElement.textContent =
      "This is your country. Its national policies, economic conditions and diplomatic decisions are simulated.";
  } else if (annexed) {
    infoElement.textContent =
      `This territory has been annexed and is now part of ${mapGameState.countryName}.`;
  } else if (changedTerritories.has(code)) {
    infoElement.textContent =
      "This country has been affected by a simulated conflict. Its territorial ownership has not changed.";
  } else {
    infoElement.textContent =
      "Foreign country selected. Your actions may affect diplomatic relations, trade and international developments.";
  }

  if (stats) {
    statsElement.innerHTML = `
      <p>Approval: ${Number(stats.politics?.approval || 0).toFixed(1)}%</p>
      <p>Stability: ${Number(stats.politics?.stability || 0).toFixed(1)}/100</p>
      <p>GDP index: ${Number(stats.economy?.gdp || 0).toFixed(2)}</p>
      <p>Annexed territories: ${(stats.territories?.annexed || []).length}</p>
    `;
  } else if (annexed) {
    statsElement.innerHTML = `
      <p>Territorial status: Annexed</p>
      <p>Administered by: ${mapGameState.countryName}</p>
      <p>Ownership changed following a simulated conquest.</p>
    `;
  } else {
    statsElement.innerHTML = `
      <p>Country code: ${code}</p>
      <p>Use diplomacy or the War tab to make decisions involving this country.</p>
    `;
  }
}

export function updateMapGameState(game) {
  mapGameState = game;

  refreshMapStyles();

  if (game) {
    const selectedCode = selectedCountry || game.countryCode;
    const selectedFeature = countryFeatures.find(feature =>
      getFeatureCode(feature) === selectedCode
    );

    const selectedName = selectedFeature?.properties?.ADMIN ||
      selectedFeature?.properties?.name ||
      selectedCode;

    showMapCountry(selectedCode, selectedName);
  }
}

export function markTerritorialChange(code, description) {
  if (!code) return;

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

const GEOJSON_URL="https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";
let map=null,geoLayer=null,selectedCountry=null,mapGameState=null;
const changedTerritories=new Set();
let geoJSONPromise=null;
const countryAliases={"United States of America":"USA","United Kingdom":"GBR","France":"FRA","Germany":"DEU","Jordan":"JOR","Qatar":"QAT","Palestine":"PSE","Lebanon":"LBN","Syria":"SYR","China":"CHN","Russia":"RUS","Japan":"JPN","India":"IND","Turkey":"TUR","Brazil":"BRA","Canada":"CAN","Saudi Arabia":"SAU","South Korea":"KOR","Czechia":"CZE","Türkiye":"TUR"};
function getFeatureCode(feature){const p=feature.properties||{};for(const code of [p.ISO_A3,p.ADM0_A3,p.iso_a3,p.SOV_A3])if(code&&code!=="-99")return code;return countryAliases[p.ADMIN]||countryAliases[p.name]||null;}
function loadGeoJSON(){if(!geoJSONPromise)geoJSONPromise=fetch(GEOJSON_URL).then(r=>{if(!r.ok)throw Error("Map data unavailable");return r.json();}).catch(e=>{geoJSONPromise=null;throw e;});return geoJSONPromise;}
function isAnnexed(code){return(mapGameState?.territories?.annexed||[]).includes(code);}
export async function initialiseMap(game,onSelect){
  mapGameState=game;const container=document.getElementById("worldMap");if(!container||!window.L)return;
  if(map){try{map.remove();}catch(e){console.warn("Map cleanup failed",e);}map=null;}geoLayer=null;
  const instance=window.L.map(container,{zoomControl:true,minZoom:2,maxZoom:9,worldCopyJump:true,preferCanvas:true}).setView([20,0],2);map=instance;
  window.L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png",{attribution:"&copy; OpenStreetMap &copy; CARTO",subdomains:"abcd",maxZoom:19}).addTo(instance);
  try{
    const geojson=await loadGeoJSON();if(map!==instance||!container.isConnected)return;
    geoLayer=window.L.geoJSON(geojson,{style:featureStyle,onEachFeature:(feature,layer)=>{
      const code=getFeatureCode(feature),name=feature.properties?.ADMIN||feature.properties?.name||code||"Unknown";
      layer.bindTooltip(name,{sticky:true});layer.on("click",()=>{if(!code)return;selectedCountry=code;showMapCountry(code,name);if(typeof onSelect==="function")onSelect(code,name);refreshMapStyles();});
    }}).addTo(instance);
    refreshMapStyles();showMapCountry(game.countryCode,game.countryName);
    requestAnimationFrame(()=>{if(map===instance&&container.isConnected)instance.invalidateSize({pan:false});});
  }catch(error){console.error(error);const info=document.getElementById("mapCountryInfo");if(info&&container.isConnected)info.textContent="Map data failed to load. Reopen the World Map tab to retry.";}
  const bind=(id,fn)=>document.getElementById(id)?.addEventListener("click",()=>{if(map!==instance)return;["worldViewBtn","regionalViewBtn","nationalViewBtn"].forEach(x=>document.getElementById(x)?.classList.toggle("active",x===id));fn();});
  bind("worldViewBtn",()=>instance.setView([20,0],2));bind("regionalViewBtn",()=>zoomToCountry(game.countryCode,4));bind("nationalViewBtn",()=>zoomToCountry(game.countryCode,6));
}
function featureStyle(feature){const code=getFeatureCode(feature),selected=code===selectedCountry,own=code===mapGameState?.countryCode,annexed=isAnnexed(code),changed=changedTerritories.has(code);let fillColor="#25374a",borderColor="#71849c",weight=.8;if(own){fillColor="#237c69";borderColor="#54d6b0";weight=2;}else if(annexed){fillColor="#376f91";borderColor="#76c7f2";weight=1.6;}else if(changed){fillColor="#a84258";borderColor="#ff697b";weight=1.2;}if(selected)weight=2.5;return{color:borderColor,weight,fillColor,fillOpacity:.82};}
function refreshMapStyles(){if(geoLayer)geoLayer.setStyle(featureStyle);}
function zoomToCountry(code,zoom){if(!map||!geoLayer)return;let target=null;geoLayer.eachLayer(layer=>{if(getFeatureCode(layer.feature)===code)target=layer;});if(target)map.fitBounds(target.getBounds(),{padding:[30,30],maxZoom:zoom});}
function showMapCountry(code,name){const own=code===mapGameState?.countryCode,annexed=isAnnexed(code);const title=document.getElementById("mapCountryName"),info=document.getElementById("mapCountryInfo"),stats=document.getElementById("mapCountryStats");if(title)title.textContent=own?mapGameState.countryName:(name||code||"Country");if(!info||!stats)return;if(own)info.textContent="Your country. Its national policies, economic conditions and diplomatic decisions are simulated.";else if(annexed)info.textContent="This territory is recorded as annexed by "+mapGameState.countryName+".";else if(changedTerritories.has(code))info.textContent="This country has been affected by a simulated conflict. Territorial ownership is unchanged.";else info.textContent="Foreign country selected. Inspect international developments in World News and the War Room.";if(own)stats.innerHTML="<p>Approval: "+Number(mapGameState.politics?.approval||0).toFixed(1)+"%</p><p>Stability: "+Number(mapGameState.politics?.stability||0).toFixed(1)+"/100</p><p>GDP index: "+Number(mapGameState.economy?.gdp||0).toFixed(2)+"</p>";else stats.innerHTML="<p>Country code: "+String(code||"—")+"</p><p>Territorial status: "+(annexed?"Annexed":"Unchanged")+"</p>";}
export function updateMapGameState(game){mapGameState=game;refreshMapStyles();if(game){const code=selectedCountry||game.countryCode;showMapCountry(code,code===game.countryCode?game.countryName:code);}}
export function markTerritorialChange(code,description){if(!code)return;changedTerritories.add(code);refreshMapStyles();const log=document.getElementById("territoryLog");if(log){const item=document.createElement("p");item.textContent=description;log.prepend(item);}}
export function getMapInstance(){return map;}

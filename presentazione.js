import {TZ, localDay, plusDays, summarize} from './weather.mjs?v=6';

const node = id => document.getElementById(id);
const number = new Intl.NumberFormat('it-IT', {maximumFractionDigits:2});
const time = new Intl.DateTimeFormat('it-IT', {timeZone:TZ,hour:'2-digit',minute:'2-digit'});
const date = new Intl.DateTimeFormat('it-IT', {timeZone:TZ,day:'numeric',month:'long'});
const refreshInterval = 15 * 60 * 1000;
let cities = [];
let rows = [];
let selected = null;
let forecastDay = '';
let lastSuccess = 0;
let running = false;

function tonight() {
  const hour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',hourCycle:'h23'}).format());
  return hour < 6 ? plusDays(localDay(),-1) : localDay();
}

function dateText(day) {
  return date.format(new Date(day+'T12:00:00Z'));
}

function interval(hour) {
  return time.format(new Date(hour.time*1000)) + '–' + time.format(new Date((hour.time+3600)*1000));
}

function strongest(hours, field) {
  return hours.reduce((best,hour) => hour[field] === null ? best
    : !best || hour[field] > best[field] ? hour : best, null);
}

function conditions(row) {
  if (!row.forecast) return 'Dati non disponibili';
  const rain = row.forecast.alert;
  const wind = row.gust?.gust >= 60;
  if (rain && wind) return 'Pioggia e raffiche';
  if (rain) return 'Pioggia ' + row.forecast.intensity.toLowerCase();
  if (wind) return 'Raffiche forti';
  return row.gust ? 'Sotto soglia' : 'Raffiche non disponibili';
}

function renderCity() {
  const row = rows.find(item => item.id === selected);
  if (!row) {
    node('city-forecast').textContent = 'Dati non disponibili';
    node('metrics').hidden = true;
    return;
  }
  node('city-title').textContent = row.name;
  node('city-forecast').textContent = row.forecast && conditions(row) === 'Sotto soglia'
    ? 'Pioggia e raffiche sotto soglia' : conditions(row);
  node('metrics').hidden = !row.forecast;
  if (row.forecast) {
    node('rain-peak').textContent = number.format(row.rain.mm) + ' mm/ora';
    node('rain-time').textContent = row.rain.mm > 0
      ? interval(row.rain) + ' · probabilità ' + number.format(row.rain.probability) + '%'
      : 'Probabilità max ' + number.format(row.forecast.probability) + '%';
    node('gust-peak').textContent = row.gust ? number.format(row.gust.gust) + ' km/h' : '—';
    node('gust-time').textContent = row.gust ? interval(row.gust) : 'Dato non disponibile';
  }
  for (const button of node('cities').querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(button.dataset.city === selected));
  }
}

function render(day) {
  node('night-label').textContent = dateText(day) + ' / ' + dateText(plusDays(day,1)) + ' · 18:00–06:00';
  const rain = rows.filter(row => row.forecast?.alert).length;
  const wind = rows.filter(row => row.gust?.gust >= 60).length;
  const partial = rows.some(row => !row.forecast || row.forecast.hours.some(hour => hour.gust === null));
  document.body.dataset.weather = wind ? 'wind' : rain ? 'rain' : 'clear';
  node('headline').textContent = rain && wind ? 'Pioggia e raffiche forti'
    : rain ? 'Pioggia in ' + rain + ' città'
    : wind ? 'Raffiche forti in ' + wind + ' città'
    : partial ? 'Previsioni parziali' : 'Notte tranquilla';
  node('overview').textContent = partial ? 'Campania e Roma · alcuni dati mancano'
    : 'Campania e Roma · ' + rows.length + ' città monitorate';
  selected ||= (rows.find(row => row.forecast?.alert || row.gust?.gust >= 60) || rows.find(row=>row.forecast) || rows[0]).id;
  const list = node('cities');
  const focused = document.activeElement?.dataset.city;
  list.replaceChildren();
  for (const row of rows) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.city = row.id;
    button.className = 'city';
    if (row.forecast?.alert) button.classList.add('rain');
    if (row.gust?.gust >= 60) button.classList.add('wind');
    const name = document.createElement('strong');
    const label = document.createElement('span');
    name.textContent = row.name;
    label.textContent = conditions(row);
    button.append(name,label);
    button.addEventListener('click', () => { selected = row.id; renderCity(); });
    list.append(button);
    if (focused === row.id) button.focus({preventScroll:true});
  }
  renderCity();
}

async function refresh() {
  if (running) return;
  running = true;
  const day = tonight();
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),25000);
  try {
    if (!cities.length) {
      const response = await fetch('./cities.json',{signal:controller.signal});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!Array.isArray(data) || !data.length) throw Error();
      cities = data;
    }
    const params = new URLSearchParams({
      latitude:cities.map(city=>city.latitude).join(','),
      longitude:cities.map(city=>city.longitude).join(','),
      hourly:'rain,showers,precipitation_probability,temperature_2m,weather_code,wind_gusts_10m',
      timezone:'UTC',timeformat:'unixtime',past_days:'2',forecast_days:'3',
    });
    const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params,{signal:controller.signal});
    if (!response.ok) throw Error();
    const data = await response.json();
    if (!Array.isArray(data) || data.length !== cities.length) throw Error();
    const next = cities.map((city,index) => {
      try {
        const forecast = summarize(data[index],day);
        return {...city,forecast,rain:strongest(forecast.hours,'mm'),gust:strongest(forecast.hours,'gust')};
      } catch {
        return {...city,forecast:null};
      }
    });
    if (!next.some(row=>row.forecast)) throw Error();
    rows = next;
    forecastDay = day;
    lastSuccess = Date.now();
    render(day);
    node('status').textContent = 'Aggiornato alle ' + time.format(lastSuccess) + ' · ora italiana';
  } catch {
    if (rows.length && forecastDay === day) {
      node('status').textContent = 'Ultimi dati disponibili delle ' + time.format(lastSuccess) + ' · aggiornamento in attesa';
    } else {
      rows = [];
      node('cities').replaceChildren();
      node('night-label').textContent = dateText(day) + ' / ' + dateText(plusDays(day,1)) + ' · 18:00–06:00';
      node('headline').textContent = 'Previsioni non disponibili';
      node('city-title').textContent = 'Previsione locale';
      node('overview').textContent = 'Campania e Roma · fascia notturna';
      node('status').textContent = 'In attesa di un nuovo aggiornamento';
      renderCity();
    }
  } finally {
    clearTimeout(timeout);
    running = false;
  }
}

const fullscreen = node('fullscreen');
if (!document.documentElement.requestFullscreen) fullscreen.hidden = true;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    fullscreen.textContent = 'Schermo intero non disponibile';
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement ? 'Esci da schermo intero' : 'Schermo intero';
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (Date.now()-lastSuccess > refreshInterval || forecastDay !== tonight())) refresh();
});
setInterval(() => {
  if (!document.hidden && (Date.now()-lastSuccess > refreshInterval || forecastDay !== tonight())) refresh();
},60000);
refresh();

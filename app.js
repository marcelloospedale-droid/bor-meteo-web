import {attachCharts} from './charts.mjs?v=9';
import {TZ,THRESHOLD,localDay,plusDays,summarize,usableCache} from './weather.mjs?v=6';
const $=id=>document.getElementById(id);
const format=new Intl.NumberFormat('it-IT',{maximumFractionDigits:2});
const fmt=n=>format.format(n);
const clock=epoch=>new Date(epoch*1000).toLocaleTimeString('it-IT',{timeZone:TZ,hour:'2-digit',minute:'2-digit'});
const dateLabel=day=>new Date(day+'T12:00:00Z').toLocaleDateString('it-IT',{timeZone:TZ,day:'numeric',month:'short'});
const query = new URLSearchParams(location.search);
const linkedDate = query.get('date');
const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(linkedDate || '') ? new Date(linkedDate + 'T12:00:00Z') : null;
let fixedDay = parsedDate && Number.isFinite(parsedDate.valueOf()) &&
  parsedDate.toISOString().slice(0,10) === linkedDate ? linkedDate : null;
let selected = query.get('city');
let focusLinkedCity = Boolean(selected);
let cities = [], forecasts = [], offset = 0, downloadedAt = null, loading = false, lastAttempt = 0;
const CACHE_KEY = 'bor-meteo-personal-v4';
const WIND_THRESHOLD = 60;
const tabs = ['tonight', 'tomorrow', 'day-after'];

const chartCity = $('chart-city');
const updateCharts = chartCity ? attachCharts({
  rain:$('rain-chart'), wind:$('wind-chart'), slider:$('chart-hour'), reading:$('hour-reading'),
},clock) : null;

function pageLink(id, page, day, city) {
  const link = $(id);
  if (!link) return;
  const target = new URL(page, location.href);
  target.searchParams.set('date',day);
  if (city) target.searchParams.set('city',city);
  link.href = target;
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function showNotice(message) {
  $('notice').hidden = !message;
  $('notice').textContent = message || '';
}

function currentDay() {
  return fixedDay || plusDays(localDay(), offset);
}

function windows(periods) {
  return periods.map(period => clock(period.start) + '–' + clock(period.end)).join(' · ');
}

function getRows(day) {
  return cities.map((city, index) => {
    try {
      const forecast = summarize(forecasts[index], day);
      const gusts = forecast.hours.filter(hour => hour.gust !== null);
      const peak = gusts.reduce((best, hour) => !best || hour.gust > best.gust ? hour : best, null);
      return {...city, forecast, peak, wind: peak !== null && peak.gust >= WIND_THRESHOLD};
    } catch {
      return {...city, forecast: null, peak: null, wind: false};
    }
  });
}

function render() {
  const day = currentDay();
  tabs.forEach((id, index) => {
    const active = day === plusDays(localDay(), index);
    $(id).classList.toggle('active', active);
    $(id).setAttribute('aria-pressed', String(active));
  });
  $('night-date').textContent = dateLabel(day) + ' / ' + dateLabel(plusDays(day, 1));
  pageLink('chart-link','./grafici.html',day,selected);
  if (chartCity) {
    renderCharts(day);
    return;
  }
  if (!forecasts.length) return;

  const rows = getRows(day);
  const attention = rows.filter(row => row.forecast?.alert || row.wind);
  const other = rows.filter(row => !attention.includes(row));
  const rain = attention.some(row => row.forecast?.alert);
  const wind = attention.some(row => row.wind);
  const missing = rows.some(row => !row.forecast || row.forecast.hours.some(hour => hour.gust === null));
  const available = rows.some(row => row.forecast);
  const count = attention.length === 1 ? '1 città' : attention.length + ' città';
  const weather = rain && wind ? 'mixed' : rain ? 'rain' : wind ? 'wind'
    : !available || missing ? 'cloud' : 'clear';
  $('hero-icon').closest('.night-hero').dataset.weather = weather;
  $('hero-icon').querySelector('use').setAttribute('href', '#ico-' + (weather === 'mixed' ? 'rain' : weather));
  $('summary-title').textContent = rain && wind ? 'Pioggia e raffiche forti'
    : rain ? 'Pioggia in ' + count : wind ? 'Raffiche forti in ' + count
    : !available ? 'Previsioni non disponibili'
    : missing ? 'Previsioni parziali' : 'Nessun fenomeno sopra soglia';
  const lines = [];
  if (attention.length) lines.push(attention.map(row => row.name).join(' · '));
  if (missing && available) lines.push('Alcuni dati di pioggia o vento mancano');
  if (!available) lines.push('Seleziona un’altra notte per consultare le previsioni disponibili.');
  if (day === plusDays(localDay(), 2)) lines.push('Previsione indicativa, può cambiare');
  $('summary-text').textContent = lines.join(' · ');

  const list = $('cities');
  const active = document.activeElement?.closest('.city-card')?.id;
  list.replaceChildren();
  if (attention.length) list.append(element('h2','city-group-title','Città interessate'));
  attention.forEach(row => list.append(cityCard(row)));
  if (other.length) list.append(element('h2','city-group-title',attention.length ? 'Altre città' : 'Città monitorate'));
  other.forEach(row => list.append(cityCard(row)));
  if (active) $(active)?.focus({preventScroll:true});
  if (focusLinkedCity && $('city-' + selected)) {
    focusLinkedCity = false;
    $('city-' + selected).scrollIntoView({block:'nearest'});
  }
}

function renderCharts(day) {
  if (!cities.length) return;
  if (!chartCity.options.length) {
    for (const city of cities) {
      const option = element('option','',city.name);
      option.value = city.id;
      chartCity.append(option);
    }
    chartCity.disabled = false;
  }
  const city = cities.find(row => row.id === selected) || cities[0];
  chartCity.value = city.id;
  pageLink('summary-link','./',day,city.id);
  if (!forecasts.length) return;
  let forecast;
  try {
    forecast = summarize(forecasts[cities.indexOf(city)],day);
  } catch {
    $('weather-charts').hidden = true;
    $('chart-status').textContent = 'Dati orari non disponibili per questa città e notte.';
    return;
  }
  const gusts = forecast.hours.filter(hour => hour.gust !== null);
  const peak = gusts.reduce((best,hour) => !best || hour.gust > best.gust ? hour : best,null);
  $('chart-status').textContent = gusts.length < forecast.hours.length ? 'Alcuni valori delle raffiche mancano.' : '';
  $('rain-stat').textContent = fmt(forecast.total) + ' mm totali';
  $('wind-stat').textContent = peak ? 'Picco ' + fmt(peak.gust) + ' km/h · ' + clock(peak.time) : 'Raffiche non disponibili';
  $('weather-charts').hidden = false;
  updateCharts(forecast,dateLabel(plusDays(day,1)));
}

function weatherReading(kind, label, amount, unit, context) {
  const block = element('span','city-reading ' + kind);
  const title = element('span','reading-label');
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg','use');
  use.setAttribute('href','#ico-' + kind);
  svg.setAttribute('aria-hidden','true');
  svg.append(use);
  title.append(svg,document.createTextNode(label));
  const metric = element('span','reading-metric');
  metric.append(element('strong','',amount),element('span','',unit));
  block.append(title,metric,element('span','reading-context',context));
  return block;
}

function displayRange(values) {
  const min = fmt(Math.min(...values));
  const max = fmt(Math.max(...values));
  return min === max ? min : min + '–' + max;
}

function cityCard(row) {
  const forecast = row.forecast;
  const open = selected === row.id;
  const card = element('article', 'city-item');
  card.classList.toggle('rain', Boolean(forecast?.alert));
  card.classList.toggle('wind', row.wind);
  card.classList.toggle('quiet-city', !forecast?.alert && !row.wind);
  const button = element('button','city-card');
  button.type = 'button';
  button.id = 'city-' + row.id;
  button.setAttribute('aria-expanded', String(open));
  button.setAttribute('aria-controls', 'detail-' + row.id);
  const indicator = element('span','city-indicator',open ? '−' : '+');
  indicator.setAttribute('aria-hidden','true');
  button.append(element('span','city-name',row.name), indicator);
  if (forecast?.alert) {
    const rainHours = forecast.hours.filter(hour => hour.mm >= THRESHOLD);
    const rate = displayRange(rainHours.map(hour => hour.mm));
    const chance = displayRange(rainHours.map(hour => hour.probability));
    button.append(weatherReading('rain', 'Pioggia ' + forecast.intensity.toLowerCase(), rate, 'mm/ora',
      windows(forecast.periods) + ' · Probabilità ' + chance + '%'));
  } else if (forecast && !row.wind) {
    button.append(element('span','city-context','Pioggia sotto soglia · probabilità max ' + fmt(forecast.probability) + '%'));
  } else if (!forecast) {
    button.append(element('span','city-context','Dati non disponibili per questa notte'));
  }
  if (row.wind) {
    button.append(weatherReading('wind', 'Raffiche forti', fmt(row.peak.gust), 'km/h',
      'Picco ' + windows([{start:row.peak.time,end:row.peak.time + 3600}])));
  } else if (forecast && forecast.hours.some(hour => hour.gust === null)) {
    button.append(element('span','city-context','Dati sulle raffiche incompleti'));
  }
  button.addEventListener('click', () => {
    selected = open ? null : row.id;
    render();
  });
  card.append(button);
  const panel = element('div','detail-panel');
  panel.id = 'detail-' + row.id;
  panel.hidden = !open;
  if (open) renderDetail(row, panel);
  card.append(panel);
  return card;
}

function renderDetail(row, panel) {
  const forecast = row.forecast;
  if (!forecast) {
    panel.append(element('p','','Le previsioni di questa città non sono disponibili per la notte selezionata.'));
    return;
  }
  panel.append(element('h3','','Pioggia ora per ora'),
    element('p','hint','Totale ' + fmt(forecast.total) + ' mm · probabilità massima ' + fmt(forecast.probability) + '%'));
  panel.append(timeline(row, 'rain'));
  panel.append(element('h3','timeline-title','Raffiche ora per ora'),
    element('p','hint',row.peak ? 'Picco ' + fmt(row.peak.gust) + ' km/h · soglia vento forte 60 km/h' : 'Dati sulle raffiche non disponibili'));
  panel.append(timeline(row, 'wind'));
}

function timeline(row, kind) {
  const isRain = kind === 'rain';
  const list = element('div','timeline');
  list.tabIndex = 0;
  list.setAttribute('role','region');
  list.setAttribute('aria-label',(isRain ? 'Pioggia' : 'Raffiche') + ' ora per ora, scorri orizzontalmente');
  for (const hour of row.forecast.hours) {
    const time = clock(hour.time);
    const midnight = time === '00:00';
    const value = isRain ? fmt(hour.mm) + ' mm' : hour.gust === null ? '—' : fmt(hour.gust) + ' km/h';
    const cell = element('button','hour');
    cell.type = 'button';
    cell.classList.toggle('midnight',midnight);
    cell.classList.toggle('strong',!isRain && hour.gust >= WIND_THRESHOLD);
    cell.classList.toggle('peak',isRain ? hour.mm >= THRESHOLD && hour.mm === row.forecast.peak : row.peak?.time === hour.time);
    cell.append(element('span','',midnight ? dateLabel(localDay(new Date(hour.time * 1000))) + ' · 00:00' : time),
      element('strong','',value));
    if (isRain) cell.append(element('span','',fmt(hour.probability) + '%'));
    cell.setAttribute('aria-label',time + ' · ' + (isRain ? 'pioggia ' : 'raffiche ') + value + ' · apri dettaglio');
    cell.addEventListener('click', () => {
      const amount = fmt(hour.mm) + ' mm' + (hour.mm < THRESHOLD ? ' (sotto soglia)' : '');
      const wind = hour.wind === null ? 'non disponibile' : fmt(hour.wind) + ' km/h';
      const gust = hour.gust === null ? 'non disponibile' : fmt(hour.gust) + ' km/h';
      help('Dettaglio orario','<p>' + row.name + ' · ' + dateLabel(localDay(new Date(hour.time * 1000))) +
        ' · ' + time + '–' + clock(hour.time + 3600) + '</p><p>Pioggia: ' + amount +
        '<br>Probabilità: ' + fmt(hour.probability) + '%<br>Vento: ' + wind + '<br>Raffica massima: ' + gust + '</p>');
    });
    list.append(cell);
  }
  return list;
}
function cached(){try{const data=JSON.parse(localStorage.getItem(CACHE_KEY));return usableCache(data,cities.length,currentDay())?data:null;}catch{return null;}}
function markUpdated(prefix='Aggiornato'){$('updated').textContent=downloadedAt?`${prefix} ${new Date(downloadedAt).toLocaleString('it-IT',{timeZone:TZ,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}`:'Previsioni non disponibili';}
async function load(force=false){
  if(loading||Date.now()-lastAttempt<5000)return;loading=true;lastAttempt=Date.now();$('refresh').disabled=true;
  const old=cached() || (forecasts.length ? {forecasts,downloadedAt} : null);
  if(!force&&old&&Date.now()-old.downloadedAt<15*60000){forecasts=old.forecasts;downloadedAt=old.downloadedAt;markUpdated();showNotice('');render();loading=false;$('refresh').disabled=false;return;}
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),45000);
  try{
    const params=new URLSearchParams({latitude:cities.map(c=>c.latitude).join(','),longitude:cities.map(c=>c.longitude).join(','),hourly:'rain,showers,precipitation_probability,temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m',timezone:'UTC',timeformat:'unixtime',forecast_days:'4',past_days:'1'});
    const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:controller.signal});
    if(!response.ok)throw Error('Fonte non disponibile');const data=await response.json();if(!Array.isArray(data)||data.length!==cities.length)throw Error('Risposta incompleta');
    forecasts=data;downloadedAt=Date.now();
    try{localStorage.setItem(CACHE_KEY,JSON.stringify({downloadedAt,forecasts}));}catch{}
    showNotice('');markUpdated();render();
  }catch{
    if(old){forecasts=old.forecasts;downloadedAt=old.downloadedAt;markUpdated('Ultimi dati salvati');showNotice('Aggiornamento non riuscito. Stai vedendo dati salvati: controlla data e ora, potrebbero non essere aggiornati.');render();}
    else if(chartCity){showNotice('Previsioni non disponibili. Verifica la connessione e premi Aggiorna.');$('chart-status').textContent='Dati orari non disponibili.';$('updated').textContent='Aggiornamento non riuscito';}
    else{showNotice('Non riesco a scaricare le previsioni. Verifica la connessione e premi Aggiorna. Non è possibile escludere la pioggia.');$('summary-title').textContent='Previsioni non disponibili';$('summary-text').textContent='Nessun dato meteo da mostrare in questo momento.';$('cities').replaceChildren(element('p','loading','Riprova con il pulsante Aggiorna.'));$('updated').textContent='Aggiornamento non riuscito';}
  }finally{clearTimeout(timeout);loading=false;$('refresh').disabled=false;}
}
function help(title,content){$('help-title').textContent=title;$('help-body').innerHTML=content;$('help-dialog').showModal();}
function notificationHelp() {
  help('Avvisi BOR Meteo','<p>Controlli alle <strong>08:07 e 16:07</strong>, ora italiana, con possibili ritardi. Gli avvisi riguardano la notte dalle 18:00 alle 06:00.</p><p>Al mattino il bot avvisa via email e Telegram se prevede pioggia da <strong>0,1 mm in un’ora con probabilità almeno del 70%</strong> nella stessa ora, o raffiche da <strong>60 km/h</strong>. Nel pomeriggio segnala i cambiamenti significativi.</p><p>La pagina aggiorna le previsioni ogni 15 minuti mentre è aperta. Il pulsante Aggiorna ricarica soltanto i dati della pagina.</p>');
}
$('notifications').addEventListener('click',notificationHelp);
$('close-dialog').addEventListener('click',()=>$('help-dialog').close());$('help-dialog').addEventListener('click',e=>{if(e.target===$('help-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();});
tabs.forEach((id, index) => $(id).addEventListener('click', () => {
  fixedDay = null;
  offset = index;
  const url = new URL(location.href);
  url.searchParams.delete('date');
  url.searchParams.delete('city');
  if (chartCity) {
    url.searchParams.set('date',currentDay());
    if (chartCity.value) url.searchParams.set('city',chartCity.value);
  }
  history.replaceState(null, '', url);
  render();
}));
chartCity?.addEventListener('change', () => {
  selected = chartCity.value;
  const url = new URL(location.href);
  url.searchParams.set('city',selected);
  url.searchParams.set('date',currentDay());
  history.replaceState(null,'',url);
  render();
});
$('refresh').addEventListener('click',()=>cities.length?load(true):init());
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();if(!cities.length)init();else if(!downloadedAt||Date.now()-downloadedAt>15*60000)load();}});
setInterval(()=>{if(!document.hidden){if(cities.length)load(true);else init();}},15*60000);
async function init(){try{const r=await fetch('./cities.json');if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data)||!data.length||data.some(c=>!c.id||!c.name||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)))throw Error();cities=data;render();await load();}catch{showNotice('Località non raggiungibili. Controlla la connessione e premi Aggiorna per riprovare.');}}
init();
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});

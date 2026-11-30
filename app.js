import {TZ,THRESHOLD,localDay,plusDays,summarize} from './weather.mjs';
const $=id=>document.getElementById(id);
const format=new Intl.NumberFormat('it-IT',{maximumFractionDigits:1});
const fmt=n=>format.format(n);
const clock=epoch=>new Date(epoch*1000).toLocaleTimeString('it-IT',{timeZone:TZ,hour:'2-digit',minute:'2-digit'});
const dateLabel=day=>new Date(day+'T12:00:00Z').toLocaleDateString('it-IT',{timeZone:TZ,day:'numeric',month:'short'});
let cities=[],forecasts=[],selected='063049',offset=0,downloadedAt=null,deferredInstall=null,loading=false,lastAttempt=0;
const CACHE_KEY='bor-meteo-personal-v4';
function icon(type){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('weather-icon');svg.setAttribute('aria-hidden','true');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#ico-'+type);svg.append(use);return svg;}
function element(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
function showNotice(text){$('notice').hidden=!text;$('notice').textContent=text||'';}
function currentDay(){return plusDays(localDay(),offset);}
function windows(periods){return periods.map(p=>`${clock(p.start)}–${clock(p.end)}`).join(' · ');}
function getRows(){return cities.map((city,i)=>{try{return {...city,forecast:summarize(forecasts[i],currentDay())};}catch{return {...city,error:true};}});}
function render(){
  $('tonight').classList.toggle('active',offset===0);$('tomorrow').classList.toggle('active',offset===1);
  $('day-after').classList.toggle('active',offset===2);
  $('tonight').setAttribute('aria-pressed',String(offset===0));$('tomorrow').setAttribute('aria-pressed',String(offset===1));$('day-after').setAttribute('aria-pressed',String(offset===2));
  const day=currentDay();$('night-date').textContent=`${dateLabel(day)} / ${dateLabel(plusDays(day,1))}`;
  if(!forecasts.length)return;
  const rows=getRows().sort((a,b)=>Number(!!b.forecast?.alert)-Number(!!a.forecast?.alert)),valid=rows.filter(r=>r.forecast),wet=valid.filter(r=>r.forecast.alert);
  $('summary-icon').replaceChildren(icon(wet.length?'rain':'clear').firstChild);
  $('summary-title').textContent=valid.length!==cities.length?'Previsioni parzialmente disponibili':wet.length?`Pioggia prevista in ${wet.length} ${wet.length===1?'località':'località'}`:'Una notte senza pioggia sopra soglia';
  const summary=wet.length?wet.map(r=>r.name).join(' · '):valid.length===cities.length?'Nelle sei città monitorate, nessuna ora raggiunge 0,1 mm.':'Alcuni dati mancano: non è possibile escludere la pioggia.';
  $('summary-text').textContent=offset===2?summary+' Previsione indicativa: può cambiare più facilmente.':summary;
  const overview=$('night-overview');overview.replaceChildren();
  for(const r of wet){const f=r.forecast;overview.append(element('p','',`${r.name}: ${windows(f.periods)} · ${f.intensity} · ${fmt(f.total)} mm · probabilità max ${fmt(f.probability)}%`));}
  const box=$('cities');box.replaceChildren();
  for(const row of rows){
    const f=row.forecast;const button=element('button','city-card'+(row.id===selected?' selected':''));button.type='button';button.setAttribute('aria-pressed',String(row.id===selected));button.setAttribute('aria-label',`${row.name}: ${f?f.alert?'pioggia prevista':'nessuna pioggia sopra soglia':'dati non disponibili'}. Mostra dettaglio`);
    const top=element('div','city-top'),names=element('div');names.append(element('h3','city-name',row.name),element('span','city-region',row.region+' · città'));top.append(names,icon(f?.alert?'rain':'cloud'));button.append(top);
    const state=element('div','city-state');state.append(element('span','tag'+(f&&!f.alert?' dry':''),f?f.alert?'PIOGGIA':'ASCIUTTO':'DATI ASSENTI'));if(f)state.append(element('span','',f.alert?f.intensity:'Sotto 0,1 mm/ora'));button.append(state);
    button.append(element('p','city-window',f?f.alert?windows(f.periods):'Nessuna fascia di pioggia':'Previsione da verificare'));
    const metrics=element('div','city-metrics');for(const [label,value,unit] of [['Totale notte',f?fmt(f.total):'—','mm'],['Probabilità max',f?fmt(f.probability):'—','%']]){const metric=element('div');metric.append(element('span','',label));const amount=element('b','',value+' ');amount.append(element('small','',unit));metric.append(amount);metrics.append(metric);}button.append(metrics);
    if(f){const gusts=f.hours.filter(h=>h.gust!==null);const peak=gusts.reduce((a,b)=>a.gust>=b.gust?a:b,{gust:-1});button.append(element('p','gust-info',gusts.length?`Raffica max ${fmt(peak.gust)} km/h · ${clock(peak.time)}–${clock(peak.time+3600)}`:'Raffiche non disponibili'));}
    button.addEventListener('click',()=>{selected=row.id;render();});box.append(button);
  }
  const row=rows.find(r=>r.id===selected)||rows[0];renderDetail(row);
}
function renderDetail(row){
  $('detail-title').textContent=row.name;$('hourly').replaceChildren();
  if(!row.forecast){$('detail-subtitle').textContent='Dati incompleti per questa notte. Riprova ad aggiornare.';$('detail-total').textContent='Totale non disponibile';return;}
  const f=row.forecast;
  $('detail-subtitle').textContent=f.alert?`Pioggia ${f.intensity.toLowerCase()} · ${windows(f.periods)}`:'Nessuna pioggia sopra soglia nella fascia osservata';
  const max=Math.max(1,f.peak);
  for(const h of f.hours){const item=element('div','hour'+(h.mm>=THRESHOLD?' wet-hour':''));item.append(element('span','hour-time',clock(h.time)),icon(h.mm>=THRESHOLD?'rain':h.code>=1?'cloud':'clear'));const space=element('div','bar-space');const bar=element('span','bar');bar.style.height=`${Math.max(2,h.mm/max*60)}px`;if(h.mm===0)bar.style.opacity='.2';space.append(bar);item.append(space,element('span','hour-mm',fmt(h.mm)+' mm'),element('span','hour-prob',fmt(h.probability)+'%'));item.title=`${clock(h.time)}–${clock(h.time+3600)}: ${fmt(h.mm)} mm, probabilità ${fmt(h.probability)}%`;$('hourly').append(item);}
  $('detail-total').textContent=`Totale ${fmt(f.total)} mm · Picco ${fmt(f.peak)} mm/ora`;
  [...$('hourly').children].forEach((item,i)=>{const h=f.hours[i];const label=h.mm<THRESHOLD?'Asciutto':h.mm<2?'Debole':h.mm<6?'Moderata':'Forte';item.classList.add(h.mm<THRESHOLD?'rain-none':h.mm<2?'rain-light':h.mm<6?'rain-medium':'rain-heavy');item.append(element('span','rain-label',label));item.tabIndex=0;item.setAttribute('role','button');item.setAttribute('aria-label',`${clock(h.time)}: ${label}, ${fmt(h.mm)} mm. Apri dettagli`);const open=()=>help('Dettaglio orario',`<p>${row.name} · ${clock(h.time)}–${clock(h.time+3600)}</p><p>Pioggia: <strong>${fmt(h.mm)} mm</strong> (${label})<br>Probabilità: ${fmt(h.probability)}%<br>Vento alle ${clock(h.time)}: ${h.wind===null?'non disponibile':fmt(h.wind)+' km/h'}<br>Raffica massima nell’ora: ${h.gust===null?'non disponibile':fmt(h.gust)+' km/h'}</p>`);item.addEventListener('click',open);item.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});});
}
function cached(){try{const data=JSON.parse(localStorage.getItem(CACHE_KEY));return data&&Array.isArray(data.forecasts)&&data.forecasts.length===cities.length?data:null;}catch{return null;}}
function markUpdated(prefix='Aggiornato'){$('updated').textContent=downloadedAt?`${prefix} ${new Date(downloadedAt).toLocaleString('it-IT',{timeZone:TZ,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}`:'Previsioni non disponibili';}
async function load(force=false){
  if(loading||Date.now()-lastAttempt<5000)return;loading=true;lastAttempt=Date.now();$('refresh').disabled=true;
  const old=cached();
  if(!force&&old&&Date.now()-old.downloadedAt<15*60000){forecasts=old.forecasts;downloadedAt=old.downloadedAt;markUpdated();showNotice('');render();loading=false;$('refresh').disabled=false;return;}
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),45000);
  try{
    const params=new URLSearchParams({latitude:cities.map(c=>c.latitude).join(','),longitude:cities.map(c=>c.longitude).join(','),hourly:'rain,showers,precipitation_probability,temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m',timezone:'UTC',timeformat:'unixtime',forecast_days:'4',past_days:'1'});
    const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:controller.signal});
    if(!response.ok)throw Error('Fonte non disponibile');const data=await response.json();if(!Array.isArray(data)||data.length!==cities.length)throw Error('Risposta incompleta');
    data.forEach(p=>summarize(p,currentDay()));forecasts=data;downloadedAt=Date.now();
    try{localStorage.setItem(CACHE_KEY,JSON.stringify({downloadedAt,forecasts}));}catch{}
    showNotice('');markUpdated();render();
  }catch{
    if(old){forecasts=old.forecasts;downloadedAt=old.downloadedAt;markUpdated('Ultimi dati salvati');showNotice('Aggiornamento non riuscito. Stai vedendo dati salvati: controlla data e ora, potrebbero non essere aggiornati.');render();}
    else{showNotice('Non riesco a scaricare le previsioni. Verifica la connessione e premi Aggiorna. Non è possibile escludere la pioggia.');$('summary-title').textContent='Previsioni non disponibili';$('summary-text').textContent='Nessun dato meteo da mostrare in questo momento.';$('cities').replaceChildren(element('p','loading','Riprova con il pulsante Aggiorna.'));$('updated').textContent='Aggiornamento non riuscito';}
  }finally{clearTimeout(timeout);loading=false;$('refresh').disabled=false;}
}
function help(title,content){$('help-title').textContent=title;$('help-body').innerHTML=content;$('help-dialog').showModal();}
function notificationHelp(){help('Gli avvisi restano con te','<p>Il controllo automatico continua su GitHub alle <strong>08:07 e alle 16:07, ora italiana</strong>, anche se questa app è chiusa.</p><p>Quando almeno una delle sei città ha pioggia prevista tra le <strong>18:00 e le 06:00</strong>, viene inviato un riepilogo alle <strong>due email già configurate</strong> e al gruppo Telegram <strong>BOR Meteo</strong>.</p><p>Se nessuna città supera 0,1 mm in un’ora, non parte un avviso meteo. L’avvio di GitHub può subire ritardi.</p><p>Il pomeriggio invia soltanto cambiamenti significativi rispetto al mattino (nuova pioggia o cessazione, intensità, almeno 2 ore di spostamento, almeno 2 mm e 50% di variazione del totale, o 30 punti di probabilità). Questa pagina controlla le previsioni anche ogni 15 minuti mentre è visibile: possono differire dal messaggio del mattino. Il pulsante Aggiorna non invia email.</p>');}
$('notifications').addEventListener('click',notificationHelp);$('notification-details').addEventListener('click',notificationHelp);
$('close-dialog').addEventListener('click',()=>$('help-dialog').close());$('help-dialog').addEventListener('click',e=>{if(e.target===$('help-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredInstall=event;});
$('install').addEventListener('click',async()=>{if(deferredInstall){await deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;return;}help('BOR Meteo, come un’app','<p>Apri il sito nel browser del dispositivo e aggiungilo alla schermata principale.</p><ul><li><strong>iPhone / iPad:</strong> in Safari, premi Condividi, poi Aggiungi alla schermata Home.</li><li><strong>Android:</strong> in Chrome, apri il menu ⋮ e scegli Installa app oppure Aggiungi a schermata Home.</li><li><strong>PC:</strong> in Chrome o Edge usa l’opzione per installare il sito come app, se disponibile.</li><li><strong>Mac:</strong> nelle versioni recenti di Safari, File → Aggiungi al Dock.</li></ul><p>Funziona anche direttamente dal browser, senza installazione. Non serve un account per consultare il meteo.</p>');});
$('tonight').addEventListener('click',()=>{offset=0;render();});$('tomorrow').addEventListener('click',()=>{offset=1;render();});$('day-after').addEventListener('click',()=>{offset=2;render();});$('refresh').addEventListener('click',()=>load(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&downloadedAt&&Date.now()-downloadedAt>15*60000)load();});
setInterval(()=>{if(!document.hidden){load(true);}},15*60000);
async function init(){try{const r=await fetch('./cities.json');if(!r.ok)throw Error();cities=await r.json();await load();}catch{showNotice('Configurazione delle località non raggiungibile. Ricarica la pagina.');}}
init();
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});

export const TZ='Europe/Rome';
export const THRESHOLD=0.1;
export function localDay(date=new Date()){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function plusDays(day,n){const date=new Date(day+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+n);return date.toISOString().slice(0,10);}
export function zonedEpoch(day,hour){
  const [y,m,d]=day.split('-').map(Number);const target=Date.UTC(y,m-1,d,hour);let instant=target;
  for(let i=0;i<3;i++){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(instant)).map(p=>[p.type,p.value]));
    const observed=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second);
    instant+=target-observed;
  }
  return instant/1000;
}
export function night(day){return {start:zonedEpoch(day,18),end:zonedEpoch(plusDays(day,1),6)};}
export function periods(hours){
  const result=[];
  for(const h of hours){if(h.mm<THRESHOLD)continue;const last=result.at(-1);if(last&&last.end===h.time)last.end=h.time+3600;else result.push({start:h.time,end:h.time+3600});}
  return result;
}
export function summarize(payload,day){
  const {start,end}=night(day);const h=payload.hourly;
  const fields=['time','rain','showers','precipitation_probability','temperature_2m','weather_code'];
  if(!h||fields.some(k=>!Array.isArray(h[k]))||new Set(fields.map(k=>h[k].length)).size!==1)throw Error('Dati orari incompleti');
  const hours=[];
  h.time.forEach((t,i)=>{
    if(t<=start||t>end)return;
    const rain=h.rain[i],showers=h.showers[i],probability=h.precipitation_probability[i];
    if(![rain,showers,probability].every(v=>typeof v==='number'&&Number.isFinite(v))||rain<0||showers<0||probability<0||probability>100)throw Error('Previsioni non disponibili');
    const gust=h.wind_gusts_10m?.[i],wind=h.wind_speed_10m?.[i-1];
    hours.push({time:t-3600,mm:Math.round((rain+showers)*1000)/1000,probability,temp:h.temperature_2m[i],code:h.weather_code[i],gust:Number.isFinite(gust)?gust:null,wind:Number.isFinite(wind)?wind:null});
  });
  if(hours.length!==(end-start)/3600||hours.some((h,i)=>h.time!==start+i*3600))throw Error('Previsione notturna incompleta');
  const peak=Math.max(...hours.map(h=>h.mm));
  return {start,end,hours,periods:periods(hours),total:Math.round(hours.reduce((s,h)=>s+h.mm,0)*100)/100,peak,probability:Math.max(...hours.map(h=>h.probability)),alert:hours.some(h=>h.mm>=THRESHOLD),intensity:peak>=6?'Forte':peak>=2?'Moderata':peak>0?'Debole':'Assente'};
}

export function usableCache(data,count,day,now=Date.now()){
 if(!data||!Number.isFinite(data.downloadedAt)||data.downloadedAt<=0||data.downloadedAt>now||!Array.isArray(data.forecasts)||data.forecasts.length!==count||!count)return false;
 try{data.forecasts.forEach(p=>summarize(p,day));return true;}catch{return false;}
}

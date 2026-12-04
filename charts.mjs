const colors = {rain:'#8bd5ff', wind:'#ffcc7c'};
const labels = new Intl.NumberFormat('it-IT', {maximumFractionDigits:2});

export function attachCharts({rain, wind, slider, reading}, clock) {
  let hours = [];
  let active = 0;
  let midnightLabel = '';

  function draw(canvas, isRain) {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height || !hours.length) return;
    const width = bounds.width, height = bounds.height;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    const left = 44, right = 18, top = 23, bottom = height - 31;
    const step = (width - left - right) / hours.length;
    const x = index => left + (index + .5) * step;
    const values = hours.map(hour => isRain ? hour.mm : hour.gust);
    const peak = Math.max(0, ...values.filter(value => value !== null));
    const tick = isRain ? Math.max(.25, Math.ceil(peak / 4 * 4) / 4) : Math.max(10, Math.ceil(peak / 4 / 10) * 10);
    const y = value => bottom - value * (bottom - top) / (tick * 4);
    const midnight = hours.findIndex(hour => clock(hour.time) === '00:00');

    const rule = (x1,y1,x2,y2,color) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(x1,y1);
      ctx.lineTo(x2,y2);
      ctx.stroke();
    };
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#aac0d4';
    ctx.fillText(isRain ? 'mm' : 'km/h', 5, 15);
    ctx.textAlign = 'right';
    for (let i=0; i<=4; i++) {
      const value = tick * i;
      rule(left,y(value),width-right,y(value),'#2d4256');
      ctx.fillStyle = '#aac0d4';
      ctx.fillText(labels.format(value),left-6,y(value)+4);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff10';
    ctx.fillRect(x(active)-step/2,top,step,bottom-top);
    if (midnight !== -1) {
      const boundary = left + midnight * step;
      rule(boundary,top,boundary,bottom,'#a9bdd1');
      ctx.fillStyle = '#e0edfa';
      ctx.fillText(midnightLabel,boundary,15);
    }
    const ticks = new Set([0, midnight, hours.length-1]);
    if (width >= 420) {
      ticks.add(Math.floor(hours.length/4));
      ticks.add(Math.floor(hours.length*3/4));
    }
    ctx.fillStyle = '#aac0d4';
    for (const index of ticks) if (index >= 0) ctx.fillText(clock(hours[index].time),x(index),bottom+20);

    if (isRain) {
      ctx.fillStyle = colors.rain;
      const bar = Math.max(2,step * .56);
      values.forEach((value,index) => ctx.fillRect(x(index)-bar/2,y(value),bar,bottom-y(value)));
      return;
    }
    ctx.lineWidth = 2;
    values.forEach((value,index) => {
      if (value === null) return;
      if (index > 0 && values[index-1] !== null) {
        rule(x(index-1),y(values[index-1]),x(index),y(value),colors.wind);
      }
      ctx.fillStyle = colors.wind;
      ctx.beginPath();
      ctx.arc(x(index),y(value),value === peak ? 4.5 : 2.5,0,Math.PI*2);
      ctx.fill();
    });
  }

  function paint() {
    draw(rain,true);
    draw(wind,false);
  }

  function select(index) {
    if (!hours.length) return;
    active = Math.max(0,Math.min(hours.length-1,index));
    slider.value = active;
    const hour = hours[active];
    const interval = clock(hour.time) + '–' + clock(hour.time + 3600);
    slider.setAttribute('aria-valuetext',interval);
    reading.textContent = interval + ' · Pioggia ' + labels.format(hour.mm) + ' mm (' +
      labels.format(hour.probability) + '%) · Raffiche ' +
      (hour.gust === null ? 'non disponibili' : labels.format(hour.gust) + ' km/h');
    paint();
  }

  slider.addEventListener('input', () => select(Number(slider.value)));
  for (const canvas of [rain,wind]) {
    canvas.addEventListener('click', event => {
      const bounds = canvas.getBoundingClientRect();
      const fraction = (event.clientX - bounds.left - 44) / (bounds.width - 62);
      select(Math.floor(fraction * hours.length));
    });
  }
  const observer = new ResizeObserver(paint);
  observer.observe(rain);
  observer.observe(wind);

  return (forecast, nextDayLabel) => {
    const previousHour = hours[active]?.time;
    hours = forecast.hours;
    midnightLabel = nextDayLabel;
    slider.max = hours.length-1;
    select(Math.max(0,hours.findIndex(hour => hour.time === previousHour)));
  };
}


'use strict';

(() => {
  const map = document.querySelector('.world');
  const routes = map.querySelector('.routes');
  const points = map.querySelector('.cities');
  const clock = map.querySelector('time');
  const label = map.querySelector('#clock-city');
  const control = map.querySelector('#motion');

  // Projected city centers on the Equal Earth base map. The curve control point
  // sets the shape of each illustrative arc, independent of visitor activity.
  const places = [
    ['Nanjing', 'Asia/Shanghai', 663.2, 131.2],
    ['San Francisco', 'America/Los_Angeles', 176.9, 115.9, 415, -69],
    ['New York', 'America/New_York', 275.7, 108.3, 461, 6],
    ['São Paulo', 'America/Sao_Paulo', 321.1, 293.1, 421, 82],
    ['London', 'Europe/London', 419.8, 82.1, 555, 26],
    ['Cape Town', 'Africa/Johannesburg', 457.4, 321.8, 497, 141],
    ['Dubai', 'Asia/Dubai', 536.6, 150.2, 578, 97],
    ['Singapore', 'Asia/Singapore', 649.5, 220, 610, 170],
    ['Sydney', 'Australia/Sydney', 726.8, 321.7, 776, 193]
  ];
  const buttons = [];
  const formatters = [];
  let selected = 0;
  let current = 0;
  let timer;

  function updateTime() {
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = formatters[current].format(now);
  }

  function display(i) {
    current = i;
    buttons.forEach((button, k) => {
      button.classList.toggle('active', k === i);
      button.setAttribute('aria-pressed', String(k === selected));
    });
    for (const route of routes.children) {
      route.classList.toggle('active', Number(route.dataset.city) === i);
    }
    label.textContent = places[i][0];
    updateTime();
  }

  places.forEach(([name, zone, x, y, cx, cy], i) => {
    formatters.push(new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }));
    if (i) {
      const route = document.createElementNS(routes.namespaceURI, 'path');
      route.setAttribute('d', 'M' + places[0][2] + ',' + places[0][3] + 'Q' + cx + ',' + cy + ' ' + x + ',' + y);
      route.setAttribute('pathLength', '100');
      route.dataset.city = i;
      const pulse = route.cloneNode();
      pulse.classList.add('pulse');
      pulse.style.animationDelay = -i * 1.67 + 's';
      pulse.style.animationDuration = (3.5 + Math.hypot(places[0][2] - x, places[0][3] - y) / 125) + 's';
      routes.append(route, pulse);
    }
    const point = document.createElement('button');
    point.type = 'button';
    point.className = i ? 'city' : 'city home';
    point.style.left = x / 840 * 100 + '%';
    point.style.top = y / 450 * 100 + '%';
    point.setAttribute('aria-label', 'Local time in ' + name);
    const tip = document.createElement('span');
    tip.textContent = name;
    point.append(tip);
    point.onpointerenter = e => { if (e.pointerType === 'mouse') display(i); };
    point.onpointerleave = () => display(selected);
    point.onfocus = () => display(i);
    point.onblur = () => display(selected);
    point.onclick = () => { selected = i; display(i); };
    points.append(point);
    buttons.push(point);
  });

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduce.matches;
  let inView = false;
  function setPlayback() {
    const running = inView && !document.hidden && !paused;
    map.classList.toggle('running', running);
    control.classList.toggle('paused', paused);
    control.title = paused ? 'Play map animation' : 'Pause map animation';
    control.setAttribute('aria-label', control.title);
    clearInterval(timer);
    updateTime();
    if (inView && !document.hidden) timer = setInterval(updateTime, 1000);
  }
  control.onclick = () => { paused = !paused; setPlayback(); };
  reduce.onchange = () => { paused = reduce.matches; setPlayback(); };
  document.addEventListener('visibilitychange', setPlayback);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    setPlayback();
  }).observe(map);
  display(0);
  map.querySelector('figcaption').hidden = false;
})();

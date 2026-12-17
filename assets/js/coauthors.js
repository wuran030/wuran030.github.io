'use strict';

// Stable positions keep teams together as the publication list changes.
// Coordinates only control composition. Every node, edge and weight comes from a byline.
const updateNetwork = (() => {
  const layout = new Map(Object.entries({
    'H Zeng':[360,125,'top'], 'MZ Abedin':[444,239,'bottom'], 'M Li':[160,172,'top'],
    'C Işık':[204,335,'bottom'], 'J Yan':[116,275,'left'], 'S Ma':[241,88,'top'],
    'AD Ahmed':[494,155,'top'], 'R Benkraiem':[461,68,'top'],
    'S Zheng':[324,356,'bottom'], 'Z Su':[415,366,'right'],
    'W Lou':[158,79], 'X Cong':[92,111], 'F Liu':[57,179], 'X Zhang':[298,34], 'G Li':[290,100],
    'B Lucey':[390,42], 'P Hajek':[565,195], 'MA Rahman':[531,265],
    'C Gong':[540,333], 'N Gao':[381,425], 'L Hu':[267,428],
    'S Ongan':[118,370], 'HF Işık':[170,426], 'C Feng':[40,229], 'Y Wang':[42,317], 'Z Sun':[151,318],
    'Z Wang':[207,217], 'C Zhang':[166,253], 'L Sha':[222,279],
    'Y Sun':[362,289], 'L Zhou':[418,304], 'D Wang':[506,307], 'K Jin':[455,419], 'Q Wu':[546,384],
    'W Guo':[251,153]
  }));
  const frame = document.querySelector('#network');
  const map = frame.querySelector('.network-map');
  const people = frame.querySelector('#people');
  const ties = frame.querySelector('#ties');
  const link = frame.querySelector('#joint-papers');
  const motion = frame.querySelector('#motion');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const center = {x:300, y:235};
  let nodes = [], edges = [], active, pinned, signature, leaveTimer;
  let visible = false, paused = reduce.matches, animation, elapsed = 0, last = 0;

  function svg(parent, tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    parent.append(el);
    return el;
  }

  // Give new collaborators an open spot near their coauthors without moving existing nodes.
  function place(node, placed) {
    const team = placed.filter(other => node.peers.has(other));
    let best = -Infinity, point;
    for (let i = 0; i < 240; i++) {
      const r = Math.sqrt((i + 1) / 240);
      const x = 300 + 272*r*Math.cos(i*2.4), y = 235 + 207*r*Math.sin(i*2.4);
      const distance = other => Math.hypot(other.x - x, other.y - y);
      const room = Math.min(distance(center) - 60, ...placed.map(n => distance(n) - n.radius));
      const score = Math.min(room, 55) - (team.length ? Math.min(...team.map(distance))*.09 : 0);
      if (score > best) { best = score; point = [x, y]; }
    }
    return point;
  }

  function drawPerson(n, i) {
    const group = n.el = svg(people, 'g', {
      class:'person', role:'button', tabindex:i ? -1 : 0, 'aria-controls':'joint-papers',
      'aria-label':n.name + ', ' + jointCount(n.count), 'aria-expanded':'false'
    });
    svg(group, 'circle', {r:Math.max(21, n.radius + 6), fill:'transparent'});
    svg(group, 'circle', {class:'aura', r:n.radius + 5});
    svg(group, 'circle', {class:'dot', r:n.radius});
    if (n.side) {
      const offset = n.radius + 10;
      const label = svg(group, 'text', {
        x:n.side === 'left' ? -offset : n.side === 'right' ? offset : 0,
        y:n.side === 'top' ? -offset : n.side === 'bottom' ? offset + 10 : 5,
        'text-anchor':n.side === 'left' ? 'end' : n.side === 'right' ? 'start' : 'middle'
      });
      label.textContent = n.name;
    }
    group.classList.toggle('major', n.count >= 6);
    group.classList.toggle('repeat', n.count > 1);
    group.classList.toggle('minor', n.count < 4);
    group.onpointerenter = e => {
      if (e.pointerType === 'mouse' && !pinned) highlight(n);
    };
    group.onpointerleave = scheduleReset;
    group.onfocus = () => highlight(n);
    group.onclick = () => {
      pinned = pinned === n ? null : n;
      highlight(pinned);
    };
    group.onkeydown = e => {
      const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[e.key];
      if (step) {
        e.preventDefault();
        pinned = null;
        nodes[(i + step + nodes.length) % nodes.length].el.focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        highlight(n);
        link.click();
      }
    };
  }

  function drawEdge(from, to, count) {
    const direct = from === center;
    const width = .55 + (Math.sqrt(count) - 1) * (direct ? .94 : .62);
    const path = svg(ties, 'path', {'stroke-width':width});
    path.classList.toggle('direct', direct);
    path.classList.toggle('strong', count > 1);
    const pulse = direct && count >= 4 ? svg(ties, 'circle', {r:3}) : null;
    edges.push({from, to, path, pulse, bend:(edges.length % 2 ? 1 : -1)*(direct ? .14 : .21)});
  }

  function position(t) {
    for (const n of nodes) {
      const amp = n.count > 1 ? 5 : 8;
      n.x = n.baseX + amp*Math.sin(t*.67 + n.phase);
      n.y = n.baseY + amp*Math.cos(t*.81 + n.phase*2);
      n.el.setAttribute('transform', 'translate(' + n.x + ' ' + n.y + ')');
    }
    for (const {from:a, to:b, path, bend, pulse} of edges) {
      const cx = (a.x + b.x)/2 + (b.y - a.y)*bend;
      const cy = (a.y + b.y)/2 - (b.x - a.x)*bend;
      path.setAttribute('d', 'M' + a.x + ',' + a.y + 'Q' + cx + ',' + cy + ' ' + b.x + ',' + b.y);
      if (pulse) {
        const u = (t*.24 + b.phase) % 1, v = 1 - u;
        pulse.setAttribute('cx', v*v*a.x + 2*u*v*cx + u*u*b.x);
        pulse.setAttribute('cy', v*v*a.y + 2*u*v*cy + u*u*b.y);
      }
    }
  }

  function tick(now) {
    // A slow drift needs at most about 30 frames per second.
    if (!last || now - last >= 32) {
      if (last) elapsed += Math.min(64, now - last)/1000;
      last = now;
      position(elapsed);
    }
    animation = requestAnimationFrame(tick);
  }

  function animate() {
    cancelAnimationFrame(animation);
    last = 0;
    if (visible && !paused && !active && !document.hidden) animation = requestAnimationFrame(tick);
    motion.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
    motion.classList.toggle('paused', paused);
  }

  function jointCount(count) {
    return count + (count === 1 ? ' joint paper' : ' joint papers');
  }

  function highlight(n) {
    clearTimeout(leaveTimer);
    active = n;
    link.hidden = !n;
    for (const person of nodes) {
      person.el.classList.toggle('dim', Boolean(n && n !== person && !n.peers.has(person)));
      person.el.setAttribute('aria-expanded', String(n === person));
      if (n) person.el.tabIndex = person === n ? 0 : -1;
    }
    for (const {from,to,path,pulse} of edges) {
      const dim = Boolean(n && from !== n && to !== n);
      path.classList.toggle('dim', dim);
      path.classList.toggle('lit', Boolean(n && !dim));
      if (pulse) pulse.style.opacity = n ? 0 : 1;
    }
    if (n) {
      link.querySelector('strong').textContent = n.name;
      link.querySelector('span').textContent = jointCount(n.count);
      link.setAttribute('aria-label', 'View ' + jointCount(n.count) + ' with ' + n.name);
      const left = n.x/600 * map.clientWidth;
      const margin = link.offsetWidth/2 + 3;
      link.style.left = Math.max(margin, Math.min(map.clientWidth - margin, left)) + 'px';
      const below = n.y < 125;
      link.classList.toggle('below', below);
      link.style.top = (n.y + (below ? 1 : -1)*(n.radius + 10))/470*100 + '%';
    }
    animate();
  }

  function reset() {
    pinned = null;
    highlight(null);
  }
  // Allow the pointer to cross the gap between a node and its paper link.
  function scheduleReset() {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => {
      if (!pinned && !map.contains(document.activeElement)) reset();
    }, 230);
  }
  link.onpointerenter = () => clearTimeout(leaveTimer);
  link.onpointerleave = scheduleReset;
  map.onpointerleave = () => { if (!pinned && !map.contains(document.activeElement)) reset(); };
  map.onfocusout = e => { if (!map.contains(e.relatedTarget)) reset(); };
  document.addEventListener('pointerdown', e => {
    if (active && !link.contains(e.target) && !e.target.closest('.person')) reset();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && active) {
      if (document.activeElement === link) active.el.focus();
      reset();
    }
  });
  motion.onclick = () => { paused = !paused; animate(); };
  reduce.onchange = () => { paused = reduce.matches; animate(); };
  document.addEventListener('visibilitychange', animate);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; animate(); }).observe(frame);
  new ResizeObserver(() => { if (active) highlight(active); }).observe(map);

  return function updateNetwork(papers, showPapers) {
    const teams = papers.map(p => p.coauthors).filter(team => team.length);
    const next = JSON.stringify(teams);
    if (signature === next) return;
    signature = next;
    const authors = new Map();
    for (const team of teams) {
      const members = team.map(name => {
        if (!authors.has(name)) authors.set(name, {name, count:0, peers:new Map()});
        const n = authors.get(name);
        n.count++;
        return n;
      });
      for (const a of members) for (const b of members) {
        if (a !== b) a.peers.set(b, (a.peers.get(b) || 0) + 1);
      }
    }
    ties.replaceChildren();
    people.replaceChildren();
    nodes = [...authors.values()].sort((a,b) => b.count - a.count || a.name.localeCompare(b.name, 'en'));
    edges = [];
    frame.hidden = !nodes.length;
    const placed = [];
    for (const n of [...nodes].sort((a,b) => Number(layout.has(b.name)) - Number(layout.has(a.name)))) {
      [n.x, n.y, n.side] = layout.get(n.name) || place(n, placed);
      n.baseX = n.x;
      n.baseY = n.y;
      n.radius = Math.min(26, 1 + 5.3*Math.sqrt(n.count));
      placed.push(n);
    }
    nodes.forEach((n, i) => {
      n.phase = i*2.38;
      for (const [peer, count] of n.peers) if (n.name < peer.name) drawEdge(n, peer, count);
      drawPerson(n, i);
    });
    for (const n of nodes) drawEdge(center, n, n.count);
    frame.querySelector('#network-counts').textContent =
      nodes.length + (nodes.length === 1 ? ' coauthor' : ' coauthors') + '  ·  ' + jointCount(teams.length);
    link.onclick = () => {
      const name = active.name;
      reset();
      showPapers(name);
    };
    position(elapsed);
    reset();
  };
})();

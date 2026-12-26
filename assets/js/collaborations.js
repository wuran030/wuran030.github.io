'use strict';

(() => {
  // One published affiliation per coauthor. The DOI identifies its source, not
  // necessarily the author's current employer. Never infer a country from a name.
  const reviewed = [
    ['AU', 'AD Ahmed', 'Abdullahi D. Ahmed', 'RMIT University', '10.1002/for.70037'],
    ['CN', 'H Zeng', 'Hongjun Zeng', 'Nanjing Agricultural University', '10.3934/qfe.2026008'],
    ['CN', 'M Li', 'Ming Li', 'Southeast University', '10.1016/j.iref.2024.103482'],
    ['CN', 'S Ma', 'Shenglin Ma', 'North University of China', '10.3934/qfe.2026008'],
    ['CN', 'Z Su', 'Zhigang Su', 'Southeast University', '10.1016/j.eneco.2026.109679'],
    ['CN', 'S Zheng', 'Shuxian Zheng', 'Beijing Normal University', '10.1016/j.cnt.2026.100036'],
    ['CN', 'C Gong', 'Chaoyu Gong', 'Southeast University', '10.1016/j.eneco.2026.109679'],
    ['CN', 'X Cong', 'Xiaoping Cong', 'Shandong Technology and Business University', '10.1016/j.iref.2024.103482'],
    ['CN', 'F Liu', 'Feini Liu', 'Nanjing Agricultural University', '10.1016/j.iref.2024.103482'],
    ['CZ', 'P Hajek', 'Petr Hajek', 'University of Pardubice', '10.1007/s10479-026-07400-w'],
    ['FR', 'R Benkraiem', 'Ramzi Benkraiem', 'Audencia Business School', '10.1007/s10479-026-07122-z'],
    ['IE', 'B Lucey', 'Brian Lucey', 'Trinity College Dublin', '10.1002/for.70024'],
    ['TR', 'C Işık', 'Cem Işık', 'Anadolu University', '10.1016/j.jenvman.2025.125748'],
    ['GB', 'MZ Abedin', 'Mohammad Zoynul Abedin', 'Swansea University', '10.1002/for.70024', 'M Zoynul Abedin'],
    ['GB', 'MA Rahman', 'Muhammad Azizur Rahman', 'Cardiff Metropolitan University', '10.1007/s10614-026-11537-y'],
    ['US', 'J Yan', 'Jiale Yan', 'University of California, Berkeley', '10.1016/j.jenvman.2025.125748']
  ];

  // Equal Earth, 840 × 450. Each row gives the country marker, the position of
  // its clickable label, and an optional control point for the arc from Nanjing.
  const anchors = {
    AU: ['Australia', 'Australia', 702,298, 694,356, 772,223],
    CN: ['China', 'Nanjing, China', 663,131, 694,191],
    CZ: ['Czechia', 'Czechia', 448,86, 521,0, 566,14],
    FR: ['France', 'France', 424,94, 308,112, 522,40],
    IE: ['Ireland', 'Ireland', 405,78, 284,39, 557,-50],
    TR: ['Türkiye', 'Türkiye', 489,113, 487,177, 572,64],
    GB: ['United Kingdom', 'UK', 416,76, 390,-7, 560,-19],
    US: ['United States', 'USA', 227,113, 147,116, 437,-95]
  };

  const map = $('.world');
  const picker = $('#country');
  const dialog = $('#collaborators');
  const list = $('#coauthor-list');
  const motion = $('#motion');
  const authorKey = name => normalize(name).replace(/ı/g, 'i');

  const baseline = new Map([...bibliography.snapshot.papers, ...bibliography.additional]
    .map(p => [normalize(p.title), bylineKey(p.authors)]));
  const teams = new Map();
  const locations = new Map();

  function groupPapers() {
    const people = new Map();
    const byName = new Map();
    for (const [country, initials, name, institution, source, ...aliases] of reviewed) {
      const person = {country, name, institution, source, works:[]};
      people.set(authorKey(name), person);
      for (const alias of [initials, name, ...aliases]) byName.set(authorKey(alias), person);
    }
    for (const paper of papers) {
      const known = baseline.get(normalize(paper.title)) === bylineKey(paper.authors);
      splitAuthors(paper.authors).forEach((short, i) => {
        if (authorName.test(short)) return;
        // Use initials only on reviewed bylines. A new M Li might not be Ming Li.
        let person = known && byName.get(authorKey(short));
        const auto = paper.affiliations?.[i];
        if (!person && auto && !authorName.test(auto.name)) {
          const key = authorKey(auto.name);
          person = people.get(key);
          if (!person) {
            person = {...auto, source:paper.doi, works:[]};
            people.set(key, person);
          }
        }
        if (person && !person.works.includes(paper)) person.works.push(paper);
      });
    }
    teams.clear();
    locations.clear();
    for (const person of people.values()) {
      if (!person.works.length) continue;
      const code = person.country;
      if (!teams.has(code)) {
        teams.set(code, []);
        locations.set(code, anchors[code] || newLocation(person));
      }
      teams.get(code).push(person);
    }
  }

  function coauthor({name, institution, source, works}) {
    const row = el('details', 'coauthor');
    const summary = el('summary');
    const info = el('span');
    info.append(el('strong', '', name), el('span', 'institution', institution));
    summary.append(info, el('span', 'show-joint', 'Papers'));
    row.append(summary);

    const links = el('ul', 'joint-papers');
    for (const work of works.sort(byYear)) {
      const entry = el('li');
      const link = el('a', '', work.title);
      link.href = paperURL(work);
      link.append($('#scholar svg').cloneNode(true));
      const venue = el('span', '', [work.journal, work.year].filter(Boolean).join(' · '));
      if (work.doi === source) venue.append(el('span', 'source', 'Affiliation source'));
      entry.append(link, venue);
      links.append(entry);
    }
    row.append(links);
    return row;
  }

  function showCountry(code, fromMarker = false) {
    if (fromMarker) $('#label-' + code).focus({preventScroll:true});
    $('#country-name').textContent = locations.get(code)[0];
    list.replaceChildren(...teams.get(code).map(coauthor));
    list.scrollTop = 0;
    picker.value = code;
    dialog.showModal();
    playback();
  }
  picker.onchange = () => showCountry(picker.value);
  $('#close-country').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close();
  };
  dialog.onclose = () => {
    picker.value = '';
    playback();
  };

  function svg(parent, tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }

  const [, , x0, y0] = anchors.CN;
  // Project a newly seen institution using the same Equal Earth projection as world.svg.
  function newLocation({country, lat, lon}) {
    const rad = Math.PI / 180;
    const t = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * rad));
    const a = 1.340264, b = -.081106, c = .000893, d = .003796;
    const x = 420 + 147 * 2 * Math.sqrt(3) * lon * rad * Math.cos(t) /
      (3 * (a + 3*b*t**2 + 7*c*t**6 + 9*d*t**8));
    const y = 224 - 147 * t * (a + b*t**2 + c*t**6 + d*t**8);
    const name = new Intl.DisplayNames(['en'], {type:'region'}).of(country) || country;
    const label = name.length <= 12 ? name : country;
    const bend = Math.min(115, Math.hypot(x - x0, y - y) * .35);
    return [name, label, x, y, x, y, (x + x0)/2, Math.max(-30, (y + y0)/2 - bend)];
  }

  function drawCountry(code, [name, label, x, y, lx, ly, cx, cy]) {
    const home = code === 'CN';
    picker.add(new Option(name, code));
    const button = el('button', home ? 'country home' : 'country', label);
    button.id = 'label-' + code;
    button.type = 'button';
    button.setAttribute('aria-label', 'Coauthors in ' + name);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.style.left = lx / 840 * 100 + '%';
    button.style.top = ly / 450 * 100 + '%';
    $('.countries').append(button);

    const route = svg($('#connections'), 'g', {});
    if (!home) {
      const d = 'M' + x0 + ',' + y0 + 'Q' + cx + ',' + cy + ' ' + x + ',' + y;
      svg(route, 'path', {d});
      const pulse = svg(route, 'path', {d, class:'pulse', pathLength:100});
      pulse.style.animationDelay = -(x % 13) + 's';
      pulse.style.animationDuration = (2 + Math.hypot(x0 - x, y0 - y) / 90) + 's';
    }
    const marker = svg($('#markers'), 'g', {class:home ? 'marker home' : 'marker'});
    const line = svg(marker, 'line', {x1:x, y1:y, x2:lx, y2:ly});
    if (home) svg(marker, 'circle', {class:'beacon', cx:x, cy:y, r:13});
    svg(marker, 'circle', {class:'pin', cx:x, cy:y, r:home ? 11 : 5});
    svg(marker, 'circle', {class:'target', cx:x, cy:y, r:home ? 16 : 9});

    function highlight(on) {
      for (const node of [button, route, marker]) node.classList.toggle('active', on);
    }
    for (const target of [button, marker]) {
      target.onpointerenter = () => highlight(true);
      target.onpointerleave = () => highlight(false);
    }
    button.onfocus = () => highlight(true);
    button.onblur = () => highlight(false);
    button.onclick = () => showCountry(code);
    marker.onclick = () => showCountry(code, true);
    return {button, line, x, y, lx, ly, automatic:!anchors[code]};
  }

  // Reserve the space used by the original labels. Fit new labels to the
  // nearest free spot at the actual rendered size, including after rotation.
  const atlas = $('.atlas');
  let labels = [];
  function positionLabels() {
    if (!atlas.clientWidth || !labels.some(l => l.automatic)) return;
    const scale = 840 / atlas.clientWidth;
    const occupied = labels.map(({x,y}) => ({x,y,w:8,h:8}));
    for (const label of labels) {
      const {button, line, x, y} = label;
      button.hidden = false;
      const w = (button.offsetWidth / 2 + 3) * scale;
      const h = (button.offsetHeight / 2 + 4) * scale;
      let left = label.lx, top = label.ly;
      if (label.automatic) {
        let fit = false;
        for (let r = h + 15; !fit && r < 840; r += 18) {
          for (let angle = 0; angle < 2*Math.PI; angle += Math.PI/12) {
            left = x + Math.sin(angle)*r;
            top = y - Math.cos(angle)*r;
            if (left < w || left > 840-w || top < h || top > 450-h) continue;
            if (occupied.some(o => Math.abs(left-o.x) < w+o.w && Math.abs(top-o.y) < h+o.h)) continue;
            fit = true;
            break;
          }
        }
        // In a crowded viewport the pin and country menu still work.
        button.hidden = !fit;
        line.style.display = fit ? '' : 'none';
        if (!fit) continue;
        button.style.left = left / 840 * 100 + '%';
        button.style.top = top / 450 * 100 + '%';
        line.setAttribute('x2', left);
        line.setAttribute('y2', top);
      }
      occupied.push({x:left, y:top, w, h});
    }
  }

  let drawn = '';
  function updateMap() {
    if (dialog.open) return;
    groupPapers();
    const signature = JSON.stringify([...locations]);
    if (drawn === signature) return;
    drawn = signature;
    picker.length = 1;
    for (const selector of ['.countries', '#markers', '#connections']) $(selector).replaceChildren();
    labels = [...locations].sort((a,b) => a[1][0].localeCompare(b[1][0], 'en'))
      .map(([code, location]) => drawCountry(code, location))
      .sort((a,b) => Number(a.automatic) - Number(b.automatic));
    positionLabels();
  }
  document.addEventListener('publicationschange', updateMap);
  dialog.addEventListener('close', updateMap);
  new ResizeObserver(positionLabels).observe(atlas);
  document.fonts.ready.then(positionLabels);
  updateMap();

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduce.matches;
  let inView = false;
  function playback() {
    map.classList.toggle('running', inView && !document.hidden && !paused && !dialog.open);
    motion.classList.toggle('paused', paused);
    motion.title = paused ? 'Play map animation' : 'Pause map animation';
    motion.setAttribute('aria-label', motion.title);
  }
  motion.onclick = () => { paused = !paused; playback(); };
  reduce.onchange = () => { paused = reduce.matches; playback(); };
  document.addEventListener('visibilitychange', playback);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    playback();
  }).observe(map);
  playback();
  map.querySelector('figcaption').hidden = false;
})();

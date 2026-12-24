'use strict';

(() => {
  // One published affiliation per coauthor. The DOI identifies its source, not
  // necessarily the author's current employer. Never infer a country from a name.
  const teams = {
    AU: [
      ['AD Ahmed', 'Abdullahi D. Ahmed', 'RMIT University', '10.1002/for.70037']
    ],
    CN: [
      ['H Zeng', 'Hongjun Zeng', 'Nanjing Agricultural University', '10.3934/qfe.2026008'],
      ['M Li', 'Ming Li', 'Southeast University', '10.1080/13504851.2026.2716729'],
      ['S Ma', 'Shenglin Ma', 'North University of China', '10.3934/qfe.2026008'],
      ['Z Su', 'Zhigang Su', 'Southeast University', '10.1016/j.eneco.2026.109679'],
      ['S Zheng', 'Shuxian Zheng', 'Beijing Normal University', '10.1016/j.cnt.2026.100036'],
      ['C Gong', 'Chaoyu Gong', 'Southeast University', '10.1016/j.eneco.2026.109679'],
      ['X Cong', 'Xiaoping Cong', 'Shandong Technology and Business University', '10.1016/j.iref.2024.103482'],
      ['N Gao', 'Nan Gao', 'Nanjing University', '10.1016/j.agsy.2026.105036'],
      ['W Guo', 'Wei Guo', 'Shanxi College of Applied Science and Technology', '10.30955/gnj.07087'],
      ['L Hu', 'Lang Hu', 'Chongqing University', '10.1016/j.agsy.2026.105036'],
      ['G Li', 'Guangwu Li', 'Shandong Huayu University of Technology', '10.1016/j.frl.2025.107599'],
      ['F Liu', 'Feini Liu', 'Nanjing Agricultural University', '10.1016/j.iref.2024.103482'],
      ['W Lou', 'Wenqian Lou', 'Ningbo University of Finance & Economics', '10.1080/13504851.2026.2716729'],
      ['L Sha', 'Lina Sha', 'Yinchuan Energy Institute', '10.1016/j.frl.2024.105419'],
      ['Z Sun', 'Zhaoyang Sun', 'Shandong University', '10.1016/j.iref.2024.103832'],
      ['Y Wang', 'Yiwei Wang', 'Shandong University', '10.1016/j.iref.2024.103832'],
      ['Z Wang', 'Ziyuan Wang', 'Wuhan University of Technology', '10.1016/j.frl.2024.105419'],
      ['Q Wu', 'Qingyang Wu', 'Tsinghua University', '10.1016/j.frl.2024.105701'],
      ['X Zhang', 'Xilin Zhang', 'Shandong Huayu University of Technology', '10.1016/j.frl.2025.107599'],
      ['L Zhou', 'Lanxuanjie Zhou', 'Tongji University', '10.1016/j.frl.2024.105701']
    ],
    CZ: [
      ['P Hajek', 'Petr Hajek', 'University of Pardubice', '10.1007/s10479-026-07400-w'],
      ['S Ongan', 'Serdar Ongan', 'University of West Bohemia', '10.1080/0013791X.2026.2741058']
    ],
    FR: [
      ['R Benkraiem', 'Ramzi Benkraiem', 'Audencia Business School', '10.1007/s10479-026-07122-z']
    ],
    IE: [
      ['B Lucey', 'Brian Lucey', 'Trinity College Dublin', '10.1002/for.70024']
    ],
    KR: [
      ['Y Sun', 'Yizhong Sun', 'Gyeongsang National University', '10.1016/j.frl.2024.105701'],
      ['D Wang', 'Deyong Wang', 'Gyeongsang National University', '10.1016/j.frl.2024.105701']
    ],
    ES: [
      ['K Jin', 'Keyan Jin', 'University of Granada', '10.1016/j.frl.2024.105701']
    ],
    TR: [
      ['C Işık', 'Cem Işık', 'Anadolu University', '10.1080/0013791X.2026.2741058'],
      ['HF Işık', 'Huma F. Işık', 'Sabancı University', '10.1080/0013791X.2026.2741058']
    ],
    GB: [
      ['MZ Abedin', 'Mohammad Zoynul Abedin', 'Swansea University', '10.1002/for.70024', 'M Zoynul Abedin'],
      ['MA Rahman', 'Muhammad Azizur Rahman', 'Cardiff Metropolitan University', '10.1007/s10614-026-11537-y'],
      ['C Zhang', 'Cong Zhang', 'University of Leicester', '10.1016/j.frl.2024.105419']
    ],
    US: [
      ['J Yan', 'Jiale Yan', 'University of California, Berkeley', '10.1016/j.jenvman.2025.125748'],
      ['C Feng', 'Chao Feng', 'University of Kansas', '10.1016/j.iref.2024.103832']
    ]
  };

  // Equal Earth, 840 × 450. Each row gives the country marker, the position of
  // its clickable label, and an optional control point for the arc from Nanjing.
  const locations = {
    AU: ['Australia', 'Australia', 702,298, 694,356, 772,223],
    CN: ['China', 'Nanjing, China', 663,131, 694,191],
    CZ: ['Czechia', 'Czechia', 448,86, 521,0, 566,14],
    FR: ['France', 'France', 424,94, 308,112, 522,40],
    IE: ['Ireland', 'Ireland', 405,78, 284,39, 557,-50],
    KR: ['South Korea', 'South Korea', 676,121, 722,65, 683,145],
    ES: ['Spain', 'Spain', 413,110, 330,185, 514,67],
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

  function coauthor([initials, name, institution, source, ...aliases]) {
    const row = el('details', 'coauthor');
    const summary = el('summary');
    const info = el('span');
    info.append(el('strong', '', name), el('span', 'institution', institution));
    summary.append(info, el('span', 'show-joint', 'Papers'));
    row.append(summary);

    // Read the merged publication list when a country opens, including any new
    // Scholar or Crossref records. Match whole author names, not text fragments.
    const keys = new Set([initials, name, ...aliases].map(authorKey));
    const matches = papers.filter(p => splitAuthors(p.authors).some(a => keys.has(authorKey(a))));
    const cited = bibliography.snapshot.papers.find(p => p.doi === source);
    if (!matches.some(p => p.doi === source) && cited) matches.push(cited);
    const works = el('ul', 'joint-papers');
    for (const work of matches.sort(byYear)) {
      const entry = el('li');
      const link = el('a', '', work.title);
      link.href = paperURL(work);
      link.append($('#scholar svg').cloneNode(true));
      const venue = el('span', '', [work.journal, work.year].filter(Boolean).join(' · '));
      if (work.doi === source) venue.append(el('span', 'source', 'Affiliation source'));
      entry.append(link, venue);
      works.append(entry);
    }
    row.append(works);
    return row;
  }

  function showCountry(code, fromMarker = false) {
    if (fromMarker) $('#label-' + code).focus({preventScroll:true});
    $('#country-name').textContent = locations[code][0];
    list.replaceChildren(...teams[code].map(coauthor));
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

  const [, , x0, y0] = locations.CN;
  for (const [code, [name, label, x, y, lx, ly, cx, cy]] of Object.entries(locations)) {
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
    svg(marker, 'line', {x1:x, y1:y, x2:lx, y2:ly});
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
  }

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

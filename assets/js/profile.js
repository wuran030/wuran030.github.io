'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

$('#year').textContent = new Date().getFullYear();
// Retain the original visitor counter on the published site only.
if (location.hostname === 'wuran030.github.io') {
  const counter = document.createElement('script');
  counter.src = 'https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js';
  counter.async = true;
  document.body.append(counter);
}

// Navigation and the research carousel work independently of the publication feed.
const menu = $('#menu');
function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  $('#nav').classList.toggle('open', open);
}
menu.onclick = () => setMenu(menu.getAttribute('aria-expanded') !== 'true');
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('#nav').classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});
const links = $$('#nav a');
function activeSection() {
  const y = $('header').offsetHeight + 65;
  const current = links.filter(link => $(link.hash).getBoundingClientRect().top <= y).pop() || links[0];
  for (const link of links) {
    if (link === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll', activeSection, {passive:true});
window.addEventListener('resize', activeSection);
activeSection();

const studies = $$('.study');
let slide = 0;
function showStudy(delta) {
  slide = (slide + delta + studies.length) % studies.length;
  studies.forEach((study, i) => { study.hidden = slide !== i; });
  $('#counter').textContent = [slide + 1, studies.length].map(n => String(n).padStart(2, '0')).join(' / ');
}
$('#previous').onclick = () => showStudy(-1);
$('#next').onclick = () => showStudy(1);
$('.slide-controls').hidden = false;

// Match articles by Scholar ID, falling back to the normalized title for merged records.
const normalize = s => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const authorName = /^(?:R\.?|Ran)\s+Wu$/i;
const splitAuthors = authors => authors.split(/,\s*|\s+and\s+/).map(name => name.trim());
const anor = new Set(['annalsofoperationsresearch', 'annoperres', 'anor']);
const bylineKey = authors => splitAuthors(authors).map(normalize).join(',');
const byYear = (a,b) => Number(b.year) - Number(a.year) || a.title.localeCompare(b.title, 'en');
const journals = new Set(bibliography.abs3.map(normalize));
const byId = new Map(bibliography.snapshot.papers.map(p => [p.id, p]));
const byTitle = new Map(bibliography.snapshot.papers.map(p => [normalize(p.title), p]));
const feedHosts = [
  'https://raw.githubusercontent.com/wuran030/wuran030.github.io/google-scholar-stats/',
  'https://cdn.jsdelivr.net/gh/wuran030/wuran030.github.io@google-scholar-stats/'
];
const orcid = '0009-0008-1436-5736';
let scholar = bibliography.snapshot;
let crossref = {papers:[]};
let affiliations = {papers:[]};
let papers = [];
let previewSize = 10;
let expanded = false;

function scholarLink(paper) {
  const url = new URL('https://scholar.google.com/citations');
  url.searchParams.set('view_op', 'view_citation');
  url.searchParams.set('user', bibliography.profile);
  url.searchParams.set('citation_for_view', bibliography.profile + ':' + paper.id);
  return url.href;
}

function parseFeed(data) {
  if (data?.scholar_id !== bibliography.profile || !data.publications) return null;
  const rows = Object.entries(data.publications);
  if (rows.length < bibliography.snapshot.papers.length * .8) return null;
  const items = [];
  for (const [key, entry] of rows) {
    const [profile, id] = key.split(':');
    const bib = entry.bib;
    if (profile !== bibliography.profile || !/^[A-Za-z0-9_-]+$/.test(id || '') ||
        typeof bib?.title !== 'string' || !bib.title.trim()) return null;
    const known = byId.get(id) || byTitle.get(normalize(bib.title));
    items.push({
      id, title: bib.title.trim(),
      year: String(bib.pub_year || known?.year || ''),
      journal: String(bib.journal || known?.journal || bib.citation || ''),
      authors: String(bib.author || known?.authors || ''), doi: known?.doi
    });
  }
  return {updated:data.updated, papers:items};
}

function parseCrossref(data) {
  if (data?.orcid !== orcid || !Array.isArray(data.papers) || !data.papers.length) return null;
  for (const p of data.papers) {
    if (![p.title,p.authors,p.journal,p.doi,p.year].every(s => typeof s === 'string' && s.trim()) ||
        !/^10\.\d{4,9}\/\S+$/.test(p.doi) || !/^\d{4}$/.test(p.year) ||
        !splitAuthors(p.authors).some(name => authorName.test(name))) return null;
  }
  return data;
}

function parseAffiliations(data) {
  if (data?.orcid !== orcid || !Array.isArray(data.papers)) return null;
  for (const row of data.papers) {
    if (!row || typeof row.title !== 'string' || typeof row.byline !== 'string' ||
        typeof row.doi !== 'string' || !/^10\.\d{4,9}\/\S+$/.test(row.doi) ||
        !Array.isArray(row.authors) || row.authors.length !== splitAuthors(row.byline).length) return null;
    for (const a of row.authors) {
      if (a === null) continue;
      if (![a.name, a.institution, a.country].every(v => typeof v === 'string' && v.trim()) ||
          !/^[A-Z]{2}$/.test(a.country) || !Number.isFinite(a.lat) || !Number.isFinite(a.lon) ||
          Math.abs(a.lat) > 90 || Math.abs(a.lon) > 180) return null;
    }
  }
  return data;
}

function featuredFirst(items) {
  // The same paper can be a sole-authored work, an ESI paper and a journal pick.
  const highlights = new Set();
  const remaining = new Set();
  const newest = [...items].sort(byYear);
  for (const group of bibliography.featuredOrder) {
    if (group === 'solo' || group === 'esi') {
      for (const paper of newest) if (paper[group]) highlights.add(paper);
      continue;
    }
    const key = normalize(group);
    const matches = newest.filter(paper => normalize(paper.journal) === key);
    if (!matches.length) continue;
    highlights.add(matches.find(paper => paper.firstAuthor) || matches[0]);
    for (const paper of matches) remaining.add(paper);
  }
  return {
    ordered: [...new Set([...highlights, ...remaining, ...newest])],
    featuredCount: highlights.size
  };
}

function loadList() {
  const unique = new Map();
  const seenDois = new Set();
  // Preserve Scholar IDs and annotations, even once a supplemental article is indexed.
  const doiByTitle = new Map(crossref.papers.map(p => [normalize(p.title), p.doi]));
  const directory = new Map(affiliations.papers.map(row => [normalize(row.title), row]));
  for (const paper of [...scholar.papers, ...bibliography.additional, ...crossref.papers]) {
    const key = normalize(paper.title) || paper.id;
    const names = splitAuthors(paper.authors);
    const firstAuthor = authorName.test(names[0]);
    const isAnor = anor.has(normalize(paper.journal));
    if (!firstAuthor && !(isAnor && names.some(name => authorName.test(name)))) continue;

    let doi = paper.doi || doiByTitle.get(key);
    const record = directory.get(key);
    const matched = record && (!doi || doi.toLowerCase() === record.doi) &&
      bylineKey(paper.authors) === bylineKey(record.byline);
    if (matched) doi = record.doi;
    if (unique.has(key) || (doi && seenDois.has(doi.toLowerCase()))) continue;
    if (doi) seenDois.add(doi.toLowerCase());
    const journal = isAnor ? 'Annals of Operations Research' : paper.journal;
    const originalId = byTitle.get(key)?.id;
    const hasLabel = ids => ids.includes(paper.id) || ids.includes(originalId);
    const highlyCited = hasLabel(bibliography.esi);
    const hot = hasLabel(bibliography.hot);
    const esi = highlyCited || hot;
    const solo = firstAuthor && names.length === 1;
    unique.set(key, {...paper, doi, journal, esi, highlyCited, hot, firstAuthor, solo,
      affiliations: matched ? record.authors : null,
      abs:journals.has(normalize(journal))});
  }
  const {ordered, featuredCount} = featuredFirst(unique.values());
  papers = ordered;
  previewSize = Math.max(10, featuredCount);
  const date = value => new Date(value).toLocaleDateString('en-GB', {
    day:'numeric', month:'short', year:'numeric', timeZone:'UTC'
  });
  const primary = date(scholar.updated);
  const secondary = crossref.updated && date(crossref.updated);
  $('#stamp').textContent = secondary === primary ? 'Scholar & Crossref · ' + primary :
    'Scholar · ' + primary + (secondary ? ' · Crossref · ' + secondary : '');
  render();
  document.dispatchEvent(new Event('publicationschange'));
}

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function paperURL(paper) {
  return paper.doi ? 'https://doi.org/' + paper.doi :
    paper.id ? scholarLink(paper) : 'https://scholar.google.com/scholar?q=' + encodeURIComponent(paper.title);
}

function paperItem(paper) {
  const item = el('li', 'paper');
  const body = el('div');
  const heading = el('h3', 'paper-title');
  const link = el('a');
  link.href = paperURL(paper);
  const end = paper.title.lastIndexOf(' ') + 1;
  const ending = el('span', 'ending', paper.title.slice(end));
  ending.append($('#scholar svg').cloneNode(true));
  link.append(paper.title.slice(0, end), ending);
  heading.append(link);
  body.append(heading);
  if (paper.authors) {
    const authors = el('p', 'authors');
    // Keep external metadata as text, including names with apostrophes or markup.
    splitAuthors(paper.authors).forEach((name, i) => {
      if (i) authors.append(', ');
      authors.append(authorName.test(name) ? el('strong', '', 'Ran Wu') : name);
    });
    body.append(authors);
  }
  const venue = el('p', 'venue', paper.journal);
  if (paper.esi) {
    const label = paper.highlyCited && paper.hot ? 'ESI Highly Cited & Hot Paper'
      : paper.hot ? 'ESI Hot Paper' : 'ESI Highly Cited';
    venue.append(el('span', paper.hot ? 'badge esi hot' : 'badge esi', label));
  }
  if (paper.abs) {
    const badge = el('span', 'badge abs', 'ABS 3');
    badge.title = 'Chartered ABS Academic Journal Guide 2024, grade 3';
    venue.append(badge);
  }
  body.append(venue);
  item.append(el('span', 'year', paper.year || '—'), body);
  return item;
}

function render() {
  const query = $('#query').value.toLowerCase().trim().split(/\s+/);
  const filtered = papers.filter(paper => {
    const words = [paper.title, paper.journal, paper.authors.replace(/\bR\.? Wu\b/g, 'Ran Wu'), paper.year, paper.doi].join(' ').toLowerCase();
    return query.every(word => words.includes(word));
  });
  if ($('#sort').value === 'year') filtered.sort(byYear);
  const shown = expanded ? filtered : filtered.slice(0, previewSize);
  $('#papers').replaceChildren(...shown.map(paperItem));
  const total = filtered.length;
  $('#results').textContent = (total > shown.length ? 'Showing ' + shown.length + ' of ' : '') + total + (total === 1 ? ' paper' : ' papers');
  $('.empty').hidden = total > 0;
  $('#more').hidden = total <= previewSize;
  $('#more').textContent = expanded ? 'Show fewer papers' : 'Show all ' + total + ' papers';
  $('#more').setAttribute('aria-expanded', String(expanded));
}

function searchPapers() {
  expanded = false;
  render();
}
$('#query').oninput = searchPapers;
$('#sort').onchange = render;
$('#clear').onclick = () => {
  $('#query').value = '';
  searchPapers();
  $('#query').focus();
};
$('#more').onclick = () => {
  expanded = !expanded;
  render();
  if (!expanded) $('#publications').scrollIntoView();
};
loadList();
$('.library').hidden = false;

async function refresh(file, cacheKey, current, parse, apply) {
  // Each source has its own clock. A new Crossref record cannot make stale Scholar data look fresh.
  let since = current.updated ? Date.parse(current.updated) : 0;
  function accept(data) {
    if (!(Date.parse(data?.updated) > since)) return false;
    const next = parse(data);
    if (!next) return false;
    since = Date.parse(next.updated);
    apply(next);
    loadList();
    return true;
  }
  try {
    accept(JSON.parse(localStorage.getItem(cacheKey)));
  } catch { /* Local storage is optional. */ }
  for (const host of feedHosts) {
    const stop = new AbortController();
    const timeout = setTimeout(() => stop.abort(), 7000);
    try {
      const response = await fetch(host + file, {signal: stop.signal, referrerPolicy: 'no-referrer'});
      if (!response.ok) continue;
      const data = await response.json();
      if (accept(data)) {
        try { localStorage.setItem(cacheKey, JSON.stringify(data)); } catch { /* Optional. */ }
        break;
      }
      if (Date.parse(data.updated) === since) break;
    } catch { /* Try the alternate host or retain the dated local copy. */ }
    finally { clearTimeout(timeout); }
  }
}
refresh('gs_data.json', 'scholar-v1-' + bibliography.profile, scholar, parseFeed, data => { scholar = data; });
refresh('crossref.json', 'crossref-v1-' + orcid, crossref, parseCrossref, data => { crossref = data; });
refresh('affiliations.json', 'affiliations-v1-' + orcid, affiliations, parseAffiliations, data => { affiliations = data; });

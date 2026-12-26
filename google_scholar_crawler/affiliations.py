"""Resolve public affiliations for a single publication, in byline order."""

import json
import re
import unicodedata
from functools import lru_cache
from html import unescape
from http.client import HTTPException
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

CROSSREF = "https://api.crossref.org/works"
OPENALEX = "https://api.openalex.org/"
ROR = "https://api.ror.org/v2/organizations"


def _get(url):
    request = Request(url, headers={
        "User-Agent": "RanWuHomepage/1.0 (https://wuran030.github.io/)",
        "Accept": "application/json",
    })
    try:
        with urlopen(request, timeout=20 if url.startswith(CROSSREF) else 10) as response:
            data = json.load(response)
            return data if isinstance(data, dict) else {}
    except (OSError, HTTPException, ValueError):
        return {}


def _key(value):
    text = unicodedata.normalize("NFKD", unescape(value or "")).casefold().replace("ı", "i")
    return "".join(c for c in text if c.isalnum())


def _doi(value):
    doi = re.sub(r"^https?://(?:dx\.)?doi\.org/", "", (value or "").strip().lower())
    return doi if re.fullmatch(r"10\.\d{4,9}/\S+", doi) else ""


def _matches(short, full):
    # Support MZ Abedin, M. Z. Abedin and M Zoynul Abedin without matching
    # Mei Li against Ming Li. Never use the name of an OpenAlex author profile.
    if not full or not short:
        return False
    if _key(short) == _key(full):
        return True
    short = re.sub(r"(?<=\b[A-Z])\.\s+(?=[A-Z]\.\s)", "", short)
    initial, space, rest = short.partition(" ")
    if not space or not initial.isupper():
        return False
    words = full.split()
    return any(_key(initial) == _key("".join(w[0] for w in words[:i]))
               and _key(rest) == _key(" ".join(words[i:])) for i in range(1, len(words)))


def _crossref_name(author):
    return " ".join((author.get(k) or "").strip() for k in ("given", "family")).strip()


def _find_article(paper, names):
    query = urlencode({"query.title": paper["title"], "query.author": "Ran Wu", "rows": 5,
                       "select": "DOI,title,type,author,published"})
    results = _get(CROSSREF + "?" + query).get("message", {}).get("items", [])
    candidates = {}
    for item in results:
        doi = _doi(item.get("DOI"))
        authors = item.get("author") or []
        dates = (item.get("published") or {}).get("date-parts") or []
        if (not doi or item.get("type") != "journal-article"
                or _key((item.get("title") or [""])[0]) != _key(paper["title"])
                or not dates or not dates[0] or not str(paper.get("year")).isdigit()
                or abs(int(paper["year"]) - int(dates[0][0])) > 1
                or len(authors) != len(names)):
            continue
        if all(_matches(n, _crossref_name(a)) for n, a in zip(names, authors)):
            candidates[doi] = item
    return next(iter(candidates.values())) if len(candidates) == 1 else None


def _location(name, geo):
    country = geo.get("country_code")
    # OpenAlex uses latitude/longitude, ROR v2 uses GeoNames lat/lng.
    lat = geo.get("latitude", geo.get("lat"))
    lon = geo.get("longitude", geo.get("lng"))
    if (name and re.fullmatch("[A-Z]{2}", country or "") and country != "ZZ"
            and type(lat) in (int, float) and -90 <= lat <= 90
            and type(lon) in (int, float) and -180 <= lon <= 180
            and (lat or lon)):
        return {"institution": name, "country": country, "lat": lat, "lon": lon}
    return None


@lru_cache(maxsize=128)
def _organization(url):
    data = _get(url)
    if url.startswith(OPENALEX):
        if (data.get("id") or "").split("/")[-1] != url.split("/")[-1]:
            return None
        geo = data.get("geo") or {}
        return _location(data.get("display_name"), {**geo, "country_code": data.get("country_code")})

    if "?" in url:
        # ROR's affiliation endpoint explicitly marks a confident match as chosen.
        matches = [m["organization"] for m in data.get("items", []) if m.get("chosen") is True]
        if len(matches) != 1:
            return None
        data = matches[0]
    elif (data.get("id") or "").split("/")[-1] != url.split("/")[-1]:
        return None
    locations = data.get("locations") or []
    if len(locations) != 1:
        return None
    display = next((n["value"] for n in data.get("names", []) if "ror_display" in n["types"]), "")
    return _location(display, locations[0].get("geonames_details") or {})


def _openalex_location(authorship):
    # Use the institution on this work, never the author's latest employer.
    institutions = authorship.get("institutions") or []
    raw = authorship.get("raw_affiliation_strings") or []
    if not institutions and len(raw) == 1:
        return _match_affiliation(raw[0])
    if len(institutions) != 1:
        return None
    inst = institutions[0]
    key = (inst.get("id") or "").split("/")[-1]
    if re.fullmatch(r"I\d+", key):
        result = _organization(OPENALEX + "institutions/" + key)
        if result and result["country"] == inst.get("country_code"):
            return result
    return None


def _match_affiliation(value):
    text = (value or "").strip()
    if text and "@" not in text:
        return _organization(ROR + "?" + urlencode({"affiliation": text}))
    return None


def _publisher_location(author):
    affiliations = author.get("affiliation") or []
    if not affiliations:
        return None
    # Multiple addresses are common. Use the publisher's first-listed affiliation.
    primary = affiliations[0]
    for ref in primary.get("id") or []:
        key = (ref.get("id") or "").split("/")[-1]
        if ref.get("id-type") == "ROR" and re.fullmatch(r"0[a-z0-9]{8}", key):
            return _organization(ROR + "/" + key)
    return _match_affiliation(primary.get("name"))


def resolve(paper, crossref_item=None):
    """Return a DOI and aligned coauthors, with nulls for Ran Wu or uncertain rows."""
    names = [n.strip() for n in re.split(r",|\s+and\s+", paper["authors"])]
    owner = [i for i, name in enumerate(names) if _key(name) in {"rwu", "ranwu"}]
    if len(owner) != 1 or len(names) < 2:
        return None
    doi = _doi(paper.get("doi"))
    if not doi:
        crossref_item = _find_article(paper, names)
        if not crossref_item:
            return None
        doi = _doi(crossref_item["DOI"])

    path = quote(doi, safe="/")
    work = _get(OPENALEX + "works/doi:" + path)
    rows = work.get("authorships") or []
    result = [None] * len(names)
    if (_doi(work.get("doi")) == doi and len(rows) == len(names)
            and _key(rows[owner[0]].get("raw_author_name")) in {"ranwu", "rwu"}):
        for i, (short, row) in enumerate(zip(names, rows)):
            full = " ".join((row.get("raw_author_name") or "").split())
            if i != owner[0] and _matches(short, full):
                location = _openalex_location(row)
                if location:
                    result[i] = {"name": full, **location}

    if result.count(None) > 1:
        if not crossref_item:
            crossref_item = _get(CROSSREF + "/" + path).get("message") or {}
        authors = crossref_item.get("author") or []
        if (_doi(crossref_item.get("DOI")) == doi and len(authors) == len(names)
                and _key(_crossref_name(authors[owner[0]])) in {"ranwu", "rwu"}):
            for i, (short, author) in enumerate(zip(names, authors)):
                full = _crossref_name(author)
                if i != owner[0] and result[i] is None and _matches(short, full):
                    location = _publisher_location(author)
                    if location:
                        result[i] = {"name": full, **location}
    return {"doi": doi, "authors": result} if any(result) else None

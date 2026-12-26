"""Maintain independent Scholar and ORCID-matched Crossref publication feeds."""

import json
import os
import re
from datetime import datetime, timezone
from html import unescape
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

from bs4 import BeautifulSoup


PROFILE_URL = "https://scholar.google.com/citations"
ORCID = "0009-0008-1436-5736"
AGENT = "RanWuHomepage/1.0 (https://wuran030.github.io/)"
PAGE_SIZE = 100
METRICS = ("citedby", "citedby5y", "hindex", "hindex5y", "i10index", "i10index5y")


def fetch_page(scholar_id, offset):
    # Scholar permits the public profile but excludes cstart pagination in robots.txt.
    if offset:
        raise ValueError("More than one public profile page, refusing a partial list")
    params = {"user": scholar_id, "hl": "en", "pagesize": PAGE_SIZE}
    request = Request(f"{PROFILE_URL}?{urlencode(params)}", headers={"User-Agent": AGENT})
    with urlopen(request, timeout=20) as response:
        return response.read().decode("utf-8")


def parse_publication(row, scholar_id):
    link = row.select_one("a.gsc_a_at")
    query = parse_qs(urlsplit(link["href"]).query)
    key = query["citation_for_view"][0]
    title = link.get_text(strip=True)
    authors, citation = [cell.get_text(strip=True) for cell in row.select(".gs_gray")]
    year = row.select_one(".gsc_a_y").get_text(strip=True)
    count = row.select_one(".gsc_a_ac").get_text(strip=True) or "0"
    if not re.fullmatch(re.escape(scholar_id) + r":[A-Za-z0-9_-]+", key):
        raise ValueError("Unexpected publication ID")
    if not title or not count.isdecimal() or (year and not re.fullmatch(r"\d{4}", year)):
        raise ValueError("Incomplete publication record")

    # Remove the usual volume, issue, pages and year, preserving commas in titles.
    journal = re.sub(
        r"(?:\s+\d+(?:\s*\([^)]+\))?)?(?:,\s*[a-zA-Z]?\d+(?:[-–]\d+)?)?$",
        "",
        citation.removesuffix(f", {year}"),
    ).strip()
    return {
        "author_pub_id": key,
        "bib": {
            "title": title,
            "author": authors,
            "citation": citation,
            "journal": journal,
            "pub_year": year,
        },
        "num_citations": int(count),
        # Build the link from a validated ID rather than trusting an external href.
        "scholar_url": f"{PROFILE_URL}?view_op=view_citation&user={scholar_id}&citation_for_view={key}",
    }


def collect(scholar_id, fetch=fetch_page):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", scholar_id):
        raise ValueError("Invalid Google Scholar ID")
    papers = {}
    while True:
        page = BeautifulSoup(fetch(scholar_id, len(papers)), "html.parser")
        canonical = page.select_one('link[rel="canonical"]')
        if not canonical or parse_qs(urlsplit(canonical["href"]).query).get("user") != [scholar_id]:
            raise ValueError("Missing or unexpected Scholar profile")
        if not papers:
            name = page.select_one("#gsc_prf_in").get_text(strip=True)
            cells = page.select("#gsc_rsb_st .gsc_rsb_std")
            metrics = {
                key: int(cell.text) for key, cell in zip(METRICS, cells)
                if cell.text.strip().isdecimal()
            }
            if not name or "citedby" not in metrics:
                raise ValueError("Missing Scholar name or citation count")

        rows = page.select("tr.gsc_a_tr")
        more = page.select_one("#gsc_bpf_more")
        if not rows or more is None or ("disabled" not in more.attrs and len(rows) < PAGE_SIZE):
            raise ValueError("Incomplete Scholar page")
        for row in rows:
            paper = parse_publication(row, scholar_id)
            key = paper["author_pub_id"]
            if key in papers:
                raise ValueError("Duplicate publication or repeated page")
            papers[key] = paper
        if "disabled" in more.attrs:
            break

    return {
        "scholar_id": scholar_id,
        "name": name,
        **metrics,
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "publications": papers,
    }


def write_json(path, data):
    path.parent.mkdir(exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def refresh(scholar_id, output, fetch=fetch_page):
    data = collect(scholar_id, fetch)
    snapshot = output / "gs_data.json"
    if snapshot.exists():
        previous = json.loads(snapshot.read_text(encoding="utf-8"))
        # Allow individual records to be merged while rejecting a truncated list.
        if previous.get("scholar_id") == scholar_id:
            if len(data["publications"]) < 0.8 * len(previous["publications"]):
                raise ValueError("Unusually short publication list, retaining previous snapshot")
            if previous.get("citedby") and not data["citedby"]:
                raise ValueError("Citation count unexpectedly reset to zero")

    badge = {"schemaVersion": 1, "label": "citations", "message": str(data["citedby"])}
    write_json(snapshot, data)
    write_json(output / "gs_data_shieldsio.json", badge)
    print(f"Synced {len(data['publications'])} publications and {data['citedby']} citations")


def fetch_crossref():
    params = {
        "filter": f"orcid:{ORCID},type:journal-article",
        "rows": 1000,
        "select": "DOI,title,container-title,author,published,type",
    }
    request = Request("https://api.crossref.org/works?" + urlencode(params),
                      headers={"User-Agent": AGENT, "Accept": "application/json"})
    with urlopen(request, timeout=30) as response:
        return json.load(response)["message"]


def author_id(person):
    return re.sub(r"^https?://orcid\.org/", "", person.get("ORCID") or "")


def short_name(person):
    # Wiley splits this author's family name differently across deposits.
    if author_id(person) == "0000-0002-4688-0619":
        return "MZ Abedin"
    given = (person.get("given") or "").strip()
    family = (person.get("family") or "").strip()
    if not given or not family:
        return ""
    initials = "".join(word[0].upper() for word in re.findall(r"[^\W\d_]+", given))
    return f"{initials} {family}"


def crossref_papers(message):
    items = message["items"]
    if not items or len(items) != message["total-results"]:
        raise ValueError("Empty or incomplete Crossref response")
    papers = {}
    for item in items:
        doi = (item.get("DOI") or "").strip().lower()
        if item.get("type") != "journal-article" or not re.fullmatch(r"10\.\d{4,9}/\S+", doi):
            continue
        authors = item.get("author") or []
        if not any(author_id(a) == ORCID and (a.get("family") or "").strip().casefold() == "wu" and
                   (a.get("given") or "").casefold().strip(". ") in ("ran", "r") for a in authors):
            continue
        names = [short_name(a) for a in authors]
        title = unescape((item.get("title") or [""])[0]).strip()
        journal = unescape((item.get("container-title") or [""])[0]).strip()
        dates = (item.get("published") or {}).get("date-parts")
        if not title or not journal or not all(names) or not dates or not dates[0]:
            continue
        year = str(dates[0][0])
        if not re.fullmatch(r"\d{4}", year):
            continue
        papers[doi] = {"title": title, "doi": doi, "authors": ", ".join(names),
                       "year": year, "journal": journal}
    if not papers:
        raise ValueError("No journal articles with a matching ORCID and byline")
    return list(papers.values())


def previous_scholar_date(output, scholar_id):
    path = output / "gs_data.json"
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    papers = data.get("publications")
    if data.get("scholar_id") != scholar_id or not papers or not data.get("updated"):
        return None
    if not all(key.startswith(scholar_id + ":") and row.get("bib", {}).get("title")
               for key, row in papers.items()):
        return None
    return datetime.fromisoformat(data["updated"]).isoformat()


def sync(scholar_id, output, fetch=fetch_page, fetch_crossref=fetch_crossref):
    scholar_fresh = False
    try:
        refresh(scholar_id, output, fetch)
        scholar_fresh = True
    except (URLError, TimeoutError) as error:
        if isinstance(error, HTTPError) and error.code not in (403, 429) and error.code < 500:
            raise
        previous = previous_scholar_date(output, scholar_id)
        if not previous:
            raise
        print(f"::warning::Scholar unavailable ({error}). Retaining data from {previous}.")

    # Never replace Scholar IDs, citation metrics or timestamps with Crossref data.
    path = output / "crossref.json"
    try:
        message = fetch_crossref()
        papers = crossref_papers(message)
        if path.exists():
            previous = json.loads(path.read_text(encoding="utf-8"))
            if previous["orcid"] == ORCID and len(papers) < 0.8 * len(previous["papers"]):
                raise ValueError("Unusually short Crossref list")
    except (URLError, TimeoutError, ValueError, KeyError, TypeError) as error:
        if not scholar_fresh:
            raise
        print(f"::warning::Crossref unavailable ({error}). Keeping the previous supplement.")
        return
    write_json(path, {"orcid": ORCID, "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                      "papers": papers})
    print(f"Synced {len(papers)} ORCID-matched journal articles from Crossref")
    return message["items"]


if __name__ == "__main__":
    from network import update_network

    output = Path(__file__).parent / "results"
    items = sync(os.environ["GOOGLE_SCHOLAR_ID"], output)
    update_network(output, items or [], ORCID, write_json)

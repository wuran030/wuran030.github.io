"""Sync a public Google Scholar profile, including the bylines on its list pages."""

import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import urlopen

from bs4 import BeautifulSoup


PROFILE_URL = "https://scholar.google.com/citations"
PAGE_SIZE = 100
METRICS = ("citedby", "citedby5y", "hindex", "hindex5y", "i10index", "i10index5y")


def fetch_page(scholar_id, offset):
    params = {"user": scholar_id, "hl": "en", "pagesize": PAGE_SIZE}
    if offset:
        time.sleep(2)
        params["cstart"] = offset
    with urlopen(f"{PROFILE_URL}?{urlencode(params)}", timeout=20) as response:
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

    output.mkdir(exist_ok=True)
    badge = {"schemaVersion": 1, "label": "citations", "message": str(data["citedby"])}
    for path, value in ((snapshot, data), (output / "gs_data_shieldsio.json", badge)):
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        tmp.replace(path)
    print(f"Synced {len(data['publications'])} publications and {data['citedby']} citations")


if __name__ == "__main__":
    refresh(os.environ["GOOGLE_SCHOLAR_ID"], Path(__file__).parent / "results")

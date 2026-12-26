"""Build a small affiliation supplement for new papers visible on the homepage."""

import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

from affiliations import resolve


CATALOG = Path(__file__).resolve().parents[1] / "assets/js/publication-data.js"
ANOR = {"annalsofoperationsresearch", "annoperres", "anor"}


def normalized(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value).lower() if c.isalnum())


def read_catalog():
    # This same JSON object provides the site's offline fallback.
    data = CATALOG.read_text(encoding="utf-8").split("const bibliography = ", 1)[1]
    return json.loads(data.strip().removesuffix(";"))


def signature(title, authors):
    return normalized(title), tuple(normalized(n) for n in re.split(r",|\s+and\s+", authors))


def new_papers(scholar, crossref, catalog):
    """Use the same priority, byline and journal policy as profile.js."""
    reviewed = {signature(p["title"], p["authors"]) for p in
                catalog["snapshot"]["papers"] + catalog["additional"]}
    doi_by_title = {normalized(p["title"]): p["doi"] for p in crossref}
    candidates = []
    for record in scholar["publications"].values():
        bib = record["bib"]
        candidates.append({
            "title": bib["title"], "authors": bib.get("author") or "",
            "journal": bib.get("journal") or "", "year": bib.get("pub_year") or "",
            "doi": doi_by_title.get(normalized(bib["title"])),
        })
    seen = set()
    for p in candidates + crossref:
        title, authors = signature(p["title"], p["authors"])
        if title in seen or len(authors) < 2:
            continue
        owners = [i for i, n in enumerate(authors) if n in {"rwu", "ranwu"}]
        if len(owners) != 1 or (owners[0] and normalized(p["journal"]) not in ANOR):
            continue
        if re.search(r"…|\.\.\.|\bet al\b", p["authors"], re.I):
            continue
        seen.add(title)
        if (title, authors) not in reviewed:
            yield p


def update_network(output, items, orcid, write_json, lookup=resolve):
    catalog = read_catalog()
    scholar = json.loads((output / "gs_data.json").read_text(encoding="utf-8"))
    if scholar["scholar_id"] != catalog["profile"]:
        raise ValueError("Unexpected Scholar profile for affiliation lookup")
    supplement = output / "crossref.json"
    crossref = json.loads(supplement.read_text(encoding="utf-8")) if supplement.exists() else {}
    papers = crossref.get("papers", []) if crossref.get("orcid") == orcid else []
    deposits = {item.get("DOI", "").lower(): item for item in items if item.get("DOI")}

    path = output / "affiliations.json"
    previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if previous.get("orcid") != orcid:
        previous = {}
    cache = {signature(row["title"], row["byline"]): row for row in previous.get("papers", [])}
    result = []
    pending = 0
    # A slow affiliation service must not prevent publishing fresh papers.
    deadline = time.monotonic() + 180
    candidates = sorted(new_papers(scholar, papers, catalog),
                        key=lambda p: (signature(p["title"], p["authors"]) not in cache, str(p["year"])),
                        reverse=True)
    for paper in candidates:
        key = signature(paper["title"], paper["authors"])
        row = cache.get(key)
        if row and paper.get("doi") and row["doi"] != paper["doi"].lower():
            row = None
        if not row or row["authors"].count(None) > 1:
            found = None
            if time.monotonic() < deadline:
                try:
                    found = lookup(paper, deposits.get((paper.get("doi") or "").lower()))
                except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError) as error:
                    print(f"::warning::Affiliation metadata unavailable ({type(error).__name__})")
            if found:
                if row and row["doi"] == found["doi"]:
                    found["authors"] = [old or new for old, new in zip(row["authors"], found["authors"])]
                row = {"title": paper["title"], "byline": paper["authors"], **found}
        if not row or row["authors"].count(None) > 1:
            pending += 1
        if row:
            result.append(row)
    if result != previous.get("papers"):
        write_json(path, {"orcid": orcid, "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                          "papers": result})
    print(f"Affiliations beyond the reviewed catalog: {len(result)} papers, {pending} awaiting retry")

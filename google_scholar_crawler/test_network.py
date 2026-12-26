import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

import main
import network


def scholar_record(title, authors, journal="Energy Economics"):
    return {"bib": {"title": title, "author": authors, "journal": journal, "pub_year": "2026"}}


def scholar(*records):
    return {"scholar_id": "m0RQNO8AAAAJ", "publications": dict(enumerate(records))}


CROSSREF = {"orcid": main.ORCID, "papers": [
    {"doi": "10.1234/test", "title": "A new paper", "authors": "R Wu, S Lee, M Li",
     "journal": "Energy Economics", "year": "2026"}
]}
LEE = {"name": "Sun Lee", "country": "KR", "institution": "Example University", "lat": 37, "lon": 127}
LI = {"name": "Mei Li", "country": "CN", "institution": "Example University", "lat": 32, "lon": 118}


class NetworkTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.output = Path(tmp.name)
        self.file = self.output / "affiliations.json"
        self.paper = scholar_record("A new paper", "R Wu, S Lee, M Li")
        main.write_json(self.output / "gs_data.json", scholar(self.paper))

    def refresh(self, lookup):
        network.update_network(self.output, [{"DOI": "10.1234/TEST"}], main.ORCID, main.write_json, lookup)
        return json.loads(self.file.read_text())["papers"]

    def test_selection_and_reviewed_data(self):
        catalog = network.read_catalog()
        first = catalog["snapshot"]["papers"][0]
        data = scholar(scholar_record(first["title"], first["authors"]),
                       scholar_record("Not first", "S Lee, R Wu", "Finance Research Letters"),
                       scholar_record("Sole", "R Wu"),
                       scholar_record("Truncated", "R Wu, S Lee, ..."),
                       scholar_record("New ANOR paper", "S Lee, Ran Wu", "Annals of Operations Research"),
                       self.paper)
        crossref = CROSSREF["papers"] + [
            {"title": "Not first", "authors": "S Lee, R Wu", "journal": "IREF", "doi": "10.1234/no"}]
        papers = list(network.new_papers(data, crossref, catalog))
        self.assertEqual([p["title"] for p in papers], ["New ANOR paper", "A new paper"])
        self.assertEqual(papers[1]["doi"], "10.1234/test")

    def test_doiless_scholar_and_crossref_only(self):
        lookup = Mock(return_value=None)
        self.assertEqual(self.refresh(lookup), [])
        self.assertIsNone(lookup.call_args.args[0]["doi"])
        main.write_json(self.output / "gs_data.json", scholar())
        main.write_json(self.output / "crossref.json", CROSSREF)
        self.refresh(lookup)
        lookup.assert_called_with(CROSSREF["papers"][0], {"DOI": "10.1234/TEST"})

    def test_retry_retains_verified_locations_and_avoids_refetch(self):
        lookup = Mock(side_effect=[
            {"doi": "10.1234/test", "authors": [None, LEE, None]},
            TimeoutError(), {"doi": "10.1234/test", "authors": [None, None, LI]}])
        rows = self.refresh(lookup)
        self.assertEqual(rows[0]["authors"], [None, LEE, None])
        self.assertEqual(rows, self.refresh(lookup))
        rows = self.refresh(lookup)
        self.assertEqual(rows[0]["authors"], [None, LEE, LI])
        self.assertEqual(rows, self.refresh(lookup))
        self.assertEqual(lookup.call_count, 3)
        # Never reuse the old mapping after a reorder or a withdrawal.
        main.write_json(self.output / "gs_data.json", scholar(scholar_record("A new paper", "M Li, R Wu")))
        self.assertEqual(self.refresh(lookup), [])

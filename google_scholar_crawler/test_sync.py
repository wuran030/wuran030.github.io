import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock
from urllib.error import HTTPError

import main
from test_main import page


ORCID = "0009-0008-1436-5736"
WU = {"given": "Ran", "family": "Wu", "ORCID": "https://orcid.org/" + ORCID}
LI = {"given": "Mei Ling", "family": "Li"}


def crossref():
    article = {
        "DOI": "10.1234/test.1",
        "type": "journal-article",
        "author": [LI, WU],
        "title": ["A new paper"],
        "container-title": ["Journal of Forecasting"],
        "published": {"date-parts": [[2026, 1, 2]]},
    }
    # A matching name and ORCID on different authors must not establish identity.
    items = [
        article,
        {**article, "DOI": "10.1234/test.2", "type": "book-chapter", "title": ["Chapter"]},
        {**article, "DOI": "10.1234/test.3", "title": ["Namesake"], "author": [
            {**LI, "ORCID": WU["ORCID"]}, {**WU, "ORCID": "https://orcid.org/0000-0002-1825-0097"},
        ]},
    ]
    return {"total-results": len(items), "items": items}


def unavailable(code):
    return Mock(side_effect=HTTPError("https://example.org/", code, "Unavailable", {}, None))


class SyncTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.output = Path(tmp.name)
        self.snapshot = self.output / "gs_data.json"
        self.badge = self.output / "gs_data_shieldsio.json"
        self.supplement = self.output / "crossref.json"

    def test_denial_preserves_scholar_and_updates_verified_articles(self):
        main.refresh("demo", self.output, Mock(return_value=page()))
        previous = self.snapshot.read_bytes(), self.badge.read_bytes()
        for code in (403, 429):
            with self.subTest(code=code):
                fetch = unavailable(code)
                main.sync("demo", self.output, fetch, crossref)
                fetch.assert_called_once_with("demo", 0)
                self.assertEqual((self.snapshot.read_bytes(), self.badge.read_bytes()), previous)
                data = json.loads(self.supplement.read_text())
                self.assertEqual(data["orcid"], ORCID)
                self.assertTrue(data["updated"])
                self.assertEqual(len(data["papers"]), 1)
                paper = data["papers"][0]
                self.assertEqual(paper["doi"], "10.1234/test.1")
                self.assertEqual(paper["authors"], "ML Li, R Wu")
                self.assertEqual(paper["journal"], "Journal of Forecasting")
                self.assertEqual(str(paper["year"]), "2026")

    def test_denial_requires_previous_snapshot_for_this_profile(self):
        with self.assertRaises((HTTPError, RuntimeError, ValueError)):
            main.sync("demo", self.output, unavailable(403), crossref)
        main.refresh("demo", self.output, Mock(return_value=page()))
        with self.assertRaises((HTTPError, RuntimeError, ValueError)):
            main.sync("other", self.output, unavailable(403), crossref)

    def test_crossref_outage_preserves_supplement_and_updates_scholar(self):
        main.sync("demo", self.output, Mock(return_value=page()), crossref)
        previous = self.supplement.read_bytes()
        main.sync("demo", self.output, Mock(return_value=page().replace("42", "43")), unavailable(503))
        self.assertEqual(self.supplement.read_bytes(), previous)
        self.assertEqual(json.loads(self.snapshot.read_text())["citedby"], 43)

    def test_both_sources_unavailable_is_a_failure(self):
        main.sync("demo", self.output, Mock(return_value=page()), crossref)
        with self.assertRaises((HTTPError, RuntimeError, ValueError)):
            main.sync("demo", self.output, unavailable(403), unavailable(503))

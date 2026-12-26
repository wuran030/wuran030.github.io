import unittest
from unittest.mock import patch

import affiliations as af


PAPER = {"title": "An AI study", "authors": "R Wu, C Işık", "year": "2026", "doi": "10.1234/YES"}
ARTICLE = {
    "title": ["An AI study."], "published": {"date-parts": [[2025]]},
    "type": "journal-article", "DOI": PAPER["doi"],
    "author": [{"given": "Ran", "family": "Wu"},
               {"given": "Cem", "family": "Işık", "affiliation": [{"name": "Example University"}]}],
}
INST = {"id": "https://openalex.org/I123", "country_code": "TR"}
WORK = {
    "doi": "https://doi.org/10.1234/yes",
    "authorships": [
        {"raw_author_name": "Ran Wu", "institutions": [INST]},
        {"raw_author_name": "Cem Işık", "institutions": [INST]},
    ],
}
GEO = {"country_code": "TR", "latitude": 39.7, "longitude": 30.5}
ROR_RECORD = {
    "id": "https://ror.org/012345678",
    "names": [{"value": "Example University", "types": ["ror_display"]}],
    "locations": [{"geonames_details": {"country_code": "TR", "lat": 39.7, "lng": 30.5}}],
}
EXPECTED = {"doi": "10.1234/yes", "authors": [
    None, {"name": "Cem Işık", "institution": "Example University",
           "country": "TR", "lat": 39.7, "lon": 30.5},
]}


class AffiliationsTest(unittest.TestCase):
    def setUp(self):
        af._organization.cache_clear()
        self.addCleanup(af._organization.cache_clear)
        self.records = {
            af.OPENALEX + "works/doi:10.1234/yes": WORK,
            af.OPENALEX + "institutions/I123": {**INST, "display_name": "Example University", "geo": GEO}
        }
        get = patch.object(af, "_get", side_effect=lambda url: self.records.get(url, {}))
        self.get = get.start()
        self.addCleanup(get.stop)

    def test_doi_and_cached_institution(self):
        self.assertEqual(af.resolve(PAPER), EXPECTED)
        self.assertEqual(af.resolve(PAPER), EXPECTED)
        self.assertEqual(self.get.call_count, 3)

    def test_scholar_search_requires_unique_title_author_order_and_year(self):
        paper = {**PAPER, "doi": ""}
        search = (af.CROSSREF + "?query.title=An+AI+study&query.author=Ran+Wu&rows=5"
                  "&select=DOI%2Ctitle%2Ctype%2Cauthor%2Cpublished")
        for wrong in ({"published": {"date-parts": [[2021]]}}, {"title": ["Different AI study"]},
                      {"author": ARTICLE["author"][::-1]}):
            self.records[search] = {"message": {"items": [{**ARTICLE, **wrong}]}}
            self.assertIsNone(af.resolve(paper))
        self.records[search] = {"message": {"items": [ARTICLE, {**ARTICLE, "DOI": "10.1234/second"}]}}
        self.assertIsNone(af.resolve(paper))
        self.records[search] = {"message": {"items": [ARTICLE]}}
        self.assertEqual(af.resolve(paper), EXPECTED)

    def test_other_papers_profiles_and_namesakes_are_ignored(self):
        url = af.OPENALEX + "works/doi:10.1234/yes"
        for wrong in ({"doi": "10.1234/no"}, {"authorships": WORK["authorships"][::-1]},
                      {"authorships": [{"raw_author_name": "Rui Wu"}, WORK["authorships"][1]]}):
            self.records[url] = {**WORK, **wrong}
            self.assertIsNone(af.resolve(PAPER))
        self.records[url] = WORK
        self.assertIsNone(af.resolve({**PAPER, "authors": "Ran Wu, Can Işık"}))
        self.assertIsNone(af.resolve({**PAPER, "authors": "J Wu, C Işık"}))
        self.assertIsNone(af.resolve({**PAPER, "authors": "Ran Wu"}))

    def test_partial_results_preserve_byline_indexes(self):
        self.records[af.OPENALEX + "works/doi:10.1234/yes"] = {
            **WORK, "authorships": [*WORK["authorships"], {"raw_author_name": "Jane Doe"}]}
        result = af.resolve({**PAPER, "authors": "R Wu, C Isik, J Doe"})
        self.assertEqual(result["authors"], [*EXPECTED["authors"], None])

    def test_crossref_fallback_only_accepts_chosen_ror_match(self):
        self.records.clear()
        url = af.ROR + "?affiliation=Example+University"
        candidate = {"chosen": False, "organization": ROR_RECORD}
        self.records[url] = {"items": [candidate]}
        self.assertIsNone(af.resolve(PAPER, ARTICLE))
        af._organization.cache_clear()
        self.records[url] = {"items": [{**candidate, "chosen": True}]}
        self.assertEqual(af.resolve(PAPER, ARTICLE), EXPECTED)

    def test_unlinked_openalex_affiliation_via_ror(self):
        raw = {"raw_author_name": "Cem Işık", "raw_affiliation_strings": ["Example University"]}
        self.records[af.OPENALEX + "works/doi:10.1234/yes"] = {
            **WORK, "authorships": [WORK["authorships"][0], raw]}
        self.records[af.ROR + "?affiliation=Example+University"] = {
            "items": [{"chosen": True, "organization": ROR_RECORD}]}
        self.assertEqual(af.resolve(PAPER), EXPECTED)
        raw["raw_affiliation_strings"].append("Other University")
        self.assertIsNone(af.resolve(PAPER))

    def test_no_ambiguous_organization_or_impossible_coordinate(self):
        self.records.clear()
        author = {**ARTICLE["author"][1], "affiliation": [
            {"id": [{"id-type": "ROR", "id": ROR_RECORD["id"]}]}]}
        article = {**ARTICLE, "author": [ARTICLE["author"][0], author]}
        url = af.ROR + "/012345678"
        for geo in ([GEO, GEO], [{**GEO, "longitude": 181}], [{**GEO, "latitude": None}]):
            af._organization.cache_clear()
            self.records[url] = {**ROR_RECORD, "locations": [{"geonames_details": g} for g in geo]}
            self.assertIsNone(af.resolve(PAPER, article))
        af._organization.cache_clear()
        self.records[url] = ROR_RECORD
        self.assertEqual(af.resolve(PAPER, article), EXPECTED)

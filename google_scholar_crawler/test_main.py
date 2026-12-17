import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

import main


ROW = """
<tr class="gsc_a_tr">
  <td><a class="gsc_a_at" href="/citations?citation_for_view=demo:ABC_1">A &amp; B</a>
    <div class="gs_gray">R Wu, M Li</div>
    <div class="gs_gray">Chaos, Solitons &amp; Fractals 199, 116786<span>, 2025</span></div>
  </td>
  <td><a class="gsc_a_ac"></a></td><td class="gsc_a_y">2025</td>
</tr>
"""


def page(rows=ROW, more=False):
    return f"""
        <link rel="canonical" href="https://scholar.google.com/citations?user=demo">
        <div id="gsc_prf_in">Ran Wu</div>
        <table id="gsc_rsb_st"><tr><td class="gsc_rsb_std">42</td></tr></table>
        <table>{rows}</table>
        <button id="gsc_bpf_more" {"" if more else "disabled"}></button>
    """


class ScholarTest(unittest.TestCase):
    def test_single_request_and_badge(self):
        fetch = Mock(return_value=page())
        with TemporaryDirectory() as directory:
            output = Path(directory)
            main.refresh("demo", output, fetch)
            data = json.loads((output / "gs_data.json").read_text())
            badge = json.loads((output / "gs_data_shieldsio.json").read_text())
        fetch.assert_called_once_with("demo", 0)
        self.assertEqual(data["citedby"], 42)
        self.assertEqual(badge["message"], "42")
        paper = data["publications"]["demo:ABC_1"]
        self.assertEqual(paper["bib"]["title"], "A & B")
        self.assertEqual(paper["bib"]["author"], "R Wu, M Li")
        self.assertEqual(paper["bib"]["journal"], "Chaos, Solitons & Fractals")
        self.assertEqual(paper["num_citations"], 0)
        self.assertTrue(paper["scholar_url"].endswith("citation_for_view=demo:ABC_1"))

    @patch.object(main, "PAGE_SIZE", 1)
    def test_next_page(self):
        fetch = Mock(side_effect=[page(more=True), page(ROW.replace("ABC_1", "NEW"))])
        data = main.collect("demo", fetch)
        self.assertEqual(list(data["publications"]), ["demo:ABC_1", "demo:NEW"])
        fetch.assert_called_with("demo", 1)

    def test_invalid_or_short_response_retains_snapshot(self):
        with TemporaryDirectory() as directory:
            output = Path(directory)
            snapshot = output / "gs_data.json"
            previous = '{"scholar_id":"demo","publications":{"demo:ABC_1":{},"demo:NEW":{}}}'
            snapshot.write_text(previous)
            for response in ("captcha", page(""), page(ROW * 2), page(ROW.replace("demo:", "other:")), page()):
                with self.subTest(response=response), self.assertRaises(ValueError):
                    main.refresh("demo", output, Mock(return_value=response))
                self.assertEqual(snapshot.read_text(), previous)

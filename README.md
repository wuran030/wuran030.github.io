# Ran Wu · Academic homepage

English personal site for [Ran Wu](https://wuran030.github.io/), a PhD candidate at Southeast University.

## Local preview

Open `index.html` or run `bash run_server.sh` on macOS/Linux. On Windows use `run_server.bat`. The preview server uses Python 3 and listens on [localhost port 4000](http://127.0.0.1:4000/). Refresh after editing. The preview serves the working directory, so keep it bound to localhost.

The homepage uses plain HTML, CSS and JavaScript. GitHub Pages uses `_config.yml` and the two files in `_pages` to redirect old English and About links to the homepage. The plain local server does not build Jekyll redirects. The older AcadHomepage templates in `_includes`, `_layouts` and `_sass` are unused. Do not edit generated files in `_site`.

## Editing

- Edit the introduction, topics, research summaries, service and background in `index.html`.
- Research diagrams in `images/` are conceptual illustrations. The article links next to them lead to the published studies.
- The interactive network in `assets/js/coauthors.js` uses the same merged list as Publications. It counts each distinct coauthor name once per byline containing Ran Wu. Larger circles indicate more joint papers, and thicker lines indicate more papers shared by a pair. Scholar abbreviations can combine namesakes or split spelling variants. The layout table only sets positions and visible labels. New names receive positions automatically.
- Layout, typography and responsive styles live in `assets/css/profile.css`. Interaction and bibliography rendering live in `assets/js/profile.js`.
- The default “Featured first” order uses `featuredOrder` in `assets/js/publication-data.js`. It selects one paper per preferred journal, favoring first authorship and then recency. The `solo` and `esi` groups include every matching paper without duplicates. Other papers from these journals come next, followed by the remaining papers by year. Citation counts are omitted from the page.
- The local publication snapshot and manual annotations live in `assets/js/publication-data.js`. List the part of the Scholar record ID after the colon in `esi` for Highly Cited Papers and `hot` for Hot Papers. The ESI Papers filter includes both lists and shows a single combined badge for a paper in both. Review these author-confirmed labels periodically. The preview expands to include all featured papers. In `abs3`, list only journals verified as grade 3 in the [Chartered ABS Academic Journal Guide](https://charteredabs.org/academic-journal-guide/) 2024. New journals require a separate rating check.
- Use `additional` for articles absent from the Scholar profile. A matching title merges the manual entry with the Scholar entry. The DOI links in the snapshot were matched against [ORCID](https://orcid.org/0009-0008-1436-5736) and publisher records. A new article without a curated DOI links to its Scholar record.

## Publication updates

The workflow in `.github/workflows/google_scholar_crawler.yaml` runs every six hours, on manual dispatch and when the crawler or workflow changes on master or main. It needs GitHub Actions enabled and write access to the `google-scholar-stats` branch. Ordinary homepage edits no longer trigger Scholar requests.

- The [public Scholar profile](https://scholar.google.com/citations?user=m0RQNO8AAAAJ&hl=en) supplies `gs_data.json` and the citation badge. The workflow requests one public profile page with up to 100 entries. It rejects partial lists. If the GOOGLE_SCHOLAR_ID secret is set, it must match the ID in the publication data file.
- The [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) supplies `crossref.json`. Only journal articles with a DOI and a matching name and [ORCID](https://orcid.org/0009-0008-1436-5736) on the same author qualify. Publishers sometimes omit ORCID, so this feed supplements Scholar. The site merges both feeds and manual entries by DOI and normalized title, retaining Scholar IDs for ESI labels.
- If Scholar returns HTTP 403, 429 or a server error, the job warns and keeps the last valid Scholar snapshot and date for this profile. Crossref can still publish new papers. If both sources fail, or no usable Scholar baseline exists when access is denied, the job fails. Each source has its own date and browser cache. The frontend also has a bundled Scholar snapshot for offline use.

To run crawler tests in an environment with Python 3.11 and `google_scholar_crawler/requirements.txt` installed, use `python3 -m unittest discover -s google_scholar_crawler`.

## Credits

The original repository used [AcadHomepage](https://github.com/RayeRen/acad-homepage.github.io). See LICENSE. The former globe illustration uses [Natural Earth](https://www.naturalearthdata.com/) public-domain land outlines. DM Sans and Newsreader are self-hosted with their OFL licenses in `assets/fonts`.

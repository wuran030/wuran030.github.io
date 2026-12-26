# Ran Wu · Academic homepage

English personal site for [Ran Wu](https://wuran030.github.io/), PhD · Southeast University.

## Local preview

Open `index.html` or run `bash run_server.sh` on macOS/Linux. On Windows use `run_server.bat`. The preview server uses Python 3 and listens on [localhost port 4000](http://127.0.0.1:4000/). Refresh after editing. The preview serves the working directory, so keep it bound to localhost.

The homepage uses plain HTML, CSS and JavaScript. GitHub Pages uses `_config.yml` and the two files in `_pages` to redirect old English and About links to the homepage. The plain local server does not build Jekyll redirects. The older AcadHomepage templates in `_includes`, `_layouts` and `_sass` are unused. Do not edit generated files in `_site`.

## Editing

- Edit the introduction, topics, research summaries, service and background in `index.html`.
- Research diagrams in `images/` are conceptual illustrations. The article links next to them lead to the published studies.
- The sidebar uses `images/ran-wu.jpg` and a fixed location in Nanjing. The interactive coauthor map connects Nanjing to countries where coauthors have published under an institutional affiliation. It never queries visitor IP addresses or location permissions.
- The **Publications** list and coauthor map share one selection rule. Include Ran Wu’s first-authored and sole-authored papers, plus all joint papers in *Annals of Operations Research*. The Scholar and Crossref source feeds retain the full records. Search and sorting operate on the selected list.
- The map uses one affiliation from a joint publication for each person. It does not indicate citizenship or current employment. Expand a coauthor to see the papers and the source of the selected affiliation. For the reviewed baseline in `assets/js/collaborations.js`, each row in `reviewed` contains an ISO country code, byline abbreviation, full name, institution, source DOI and optional aliases.
- Layout, typography and responsive styles live in `assets/css/profile.css`. Interaction and bibliography rendering live in `assets/js/profile.js`.
- The default “Featured first” order uses `featuredOrder` in `assets/js/publication-data.js`. It selects one paper per preferred journal, favoring first authorship and then recency. The `solo` and `esi` groups include every matching paper without duplicates. Other papers from these journals come next, followed by the remaining papers by year. Citation counts are omitted from the page.
- The local publication snapshot and manual annotations live in `assets/js/publication-data.js`. List the part of the Scholar record ID after the colon in `esi` for Highly Cited Papers and `hot` for Hot Papers. Papers on both lists display one combined badge. ESI and ABS 3 are inline labels. Review these author-confirmed labels periodically. The preview expands to include all featured papers. In `abs3`, list only journals verified as grade 3 in the [Chartered ABS Academic Journal Guide](https://charteredabs.org/academic-journal-guide/) 2024. New journals require a separate rating check.
- Use `additional` for articles absent from the Scholar profile. A matching title merges the manual entry with the Scholar entry. The DOI links in the snapshot were matched against [ORCID](https://orcid.org/0009-0008-1436-5736) and publisher records. A paper without a DOI links to its Scholar record or a title search. Keep the object assigned to `bibliography` valid JSON so the sync job can identify reviewed papers.

## Publication updates

The workflow in `.github/workflows/google_scholar_crawler.yaml` runs every six hours, on manual dispatch and when the crawler, publication data or workflow changes on master or main. It needs GitHub Actions enabled and write access to the `google-scholar-stats` branch. Ordinary homepage edits no longer trigger Scholar requests.

- The [public Scholar profile](https://scholar.google.com/citations?user=m0RQNO8AAAAJ&hl=en) supplies `gs_data.json` and the citation badge. The workflow requests one public profile page with up to 100 entries. It rejects partial lists. If the GOOGLE_SCHOLAR_ID secret is set, it must match the ID in the publication data file.
- The [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) supplies `crossref.json`. Only journal articles with a DOI and a matching name and [ORCID](https://orcid.org/0009-0008-1436-5736) on the same author qualify. Publishers sometimes omit ORCID, so this feed supplements Scholar. The site merges both feeds and manual entries by DOI and normalized title, retaining Scholar IDs for ESI labels.
- If Scholar returns HTTP 403, 429 or a server error, the job warns and keeps the last valid Scholar snapshot and date for this profile. Crossref can still publish new papers. If both sources fail, or no usable Scholar baseline exists when access is denied, the job fails. Each source has its own date and browser cache. The frontend also has a bundled Scholar snapshot for offline use.

### Automatic coauthor map

The sync job checks eligible papers outside the reviewed baseline. It uses Crossref DOIs, or looks up the title when Scholar has no DOI. A title search must yield a unique matching title, author order and publication year within one year. The resolver checks [OpenAlex](https://openalex.org/) authorships and institution coordinates, with publisher metadata and [ROR affiliation matching](https://ror.readme.io/docs/api-affiliation) as fallbacks. Requests are anonymous. The browser only loads the resulting feed.

The data branch stores new matches in `affiliations.json`. A fresh installation with only reviewed papers has an empty supplement. The job reuses completed matches and retries unresolved entries on later runs. Missing metadata does not delay publication of a paper. The page checks the title, author order and available DOI before using a record. A new country gets a marker projected from the institution coordinates and a country menu entry. Existing country markers use the fixed map anchors. When updating the reviewed baseline, also check the map records for those papers.

To run crawler tests in an environment with Python 3.11 and `google_scholar_crawler/requirements.txt` installed, use `python3 -m unittest discover -s google_scholar_crawler`.

## Credits

The original repository used [AcadHomepage](https://github.com/RayeRen/acad-homepage.github.io). See LICENSE. The Equal Earth map in `images/world.svg` and the earlier globe use [Natural Earth public-domain land outlines](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/). DM Sans and Newsreader are self-hosted with their OFL licenses in `assets/fonts`.

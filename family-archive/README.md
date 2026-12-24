# Family Archive

A private family history app that runs only on your computer: fan chart, profiles, timeline, map, documents with OCR, chapters and a research log.

## Open it

Needs [Node.js](https://nodejs.org) 22 or newer. On a Mac, double-click `start.command`. Otherwise:

```bash
cd family-archive
npm ci
npm start        # http://localhost:4310
```

## Your data

Everything about the family is in `data/`:

- `data/archive.json`: people, facts, links, sources, places, chapters, searches
- `data/documents/`: scans and photos. Drop files here and reload, or use **Add scans**.
- `data/backups/`: the last 200 versions of `archive.json`

**Git ignores `data/` and GEDCOM files on purpose**, so pushing this repository never publishes the family, and also never backs it up. Copy `data/` to an encrypted drive yourself.

To restore a backup, stop the app and copy the file you want over `data/archive.json`.

## Evidence rules the app enforces

- Every person, fact, link and story needs a source.
- Every fact and link has a grade and a reason. Anything other than Unresolved needs an original record marked as viewed.
- "Not found" needs the site, collection, years and pages searched.
- GEDCOM imports arrive as Unresolved, whatever the file claims. Re-importing or overlapping files can create duplicate people; there is no merge tool.

`npm run check` applies the same rules after a hand edit and lists open slots.

## Reading documents

- **Printed text:** Tesseract, built in, for Latin, German (including Fraktur), French, Italian, Polish, Russian, Spanish, Portuguese and English. It is not reliable on handwriting.
- **Handwriting and translation:** need [Ollama](https://ollama.com) running locally with a vision model. Cloud models are not offered. Without it, type or paste the text.
- Machine text stays marked unreviewed until a person checks it against the image.

## A copy to look at

`npm run snapshot` writes `data/family-archive.html`: the whole archive in one read-only file that opens with a double-click. It contains the family's data, living people included, so treat it like `archive.json`. Scans are not included.

## Privacy

The server listens on this computer only, and the page is blocked from contacting any other site. Links to outside records open only when you click them. **Hide living people** is for showing the screen to others; it does not encrypt anything.

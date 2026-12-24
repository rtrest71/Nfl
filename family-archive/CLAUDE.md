# Family Archive: working rules

- Never invent a person, date, place, relationship or citation. Without a viewed original record, the grade is Unresolved.
- Every fact and link needs a source, a grade (Proven / Probable / Possible / Unresolved / Disproven) and a reason.
- Prefer original images to indexes and other people's trees.
- Work one generation or branch at a time. After each round, report open slots and the best next records.
- Log every search in `research`: site, collection, years, pages. Only then say "not found".
- At a login, CAPTCHA, paywall or human check, stop and ask the user. Never work around it.
- Never put a living person's details in a search, URL or upload. `living: true` is the default when unsure.
- This repository is public. Never commit `data/`, names, scans, or screenshots containing them. Tests use placeholder names only.
- Data model and rules: `shared/model.js`. Run `npm run check` after editing `data/archive.json`, and `npm test` after code changes.

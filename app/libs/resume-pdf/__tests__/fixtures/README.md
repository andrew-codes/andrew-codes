# Resume PDF check fixtures

Made from the master resume Word document, with a made-up phone number (555 555 0142) and email, and exported with LibreOffice as tagged PDF. `clean.pdf` passes. `plain-addresses.pdf` is the document before its web
addresses got `https://` and a link. Each other file is `clean.pdf`'s document broken on purpose, in one way except for `scan-and-symbol-bullets.pdf`, in Word (layout, headers, wording, bullets, the pieces of the website
address, the space between two roles in `run-together.pdf`, a role's title and description in `joined-title.pdf`, the dates at the right edge in `right-edge-dates.pdf`, a bar without its wider space in `plain-bar.pdf`,
the non-breaking spaces in `one-word-line.pdf`, a page break in `split-list.pdf`) or in the finished PDF (password, fonts, text mapping including a ligature and the zero-width space of `hidden-character.pdf`, tags,
pages, pictures, scan, links). The exception is a scanned page beside a page with symbol bullets.

`facts.json` is the resume data as it was when they were made. It is frozen on purpose: editing `app/data/resume.ts` must not break these tests.

`readings.json` is what the other readers gave for each file, which the tests use in place of Docker. After remaking a file, record it again with `node scripts/record-resume-readings.ts`.

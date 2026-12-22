# Changelog fragments

Don't edit `CHANGELOG.md` in a pull request: add a file here instead, so pull requests never conflict over it.

- Name it `<section>-<short-name>.md`, where section is one of `added`, `changed`, `deprecated`, `removed`,
  `fixed`, `security`. For example `fixed-big-campaigns.md`.
- Write one or more entries, each starting with `- `, as they should read in the changelog. No headings.

When a release is prepared, `npm run changelog` moves every fragment into the "Unreleased" section of
`CHANGELOG.md` and deletes the files. CI runs `npm run changelog -- --check`.

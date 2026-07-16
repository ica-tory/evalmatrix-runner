# evalmatrix-runner

evalmatrix-runner runs prompt variants against JSONL webhook fixtures and writes a Markdown score table. It is an offline harness: prompt files contain label, include, and exclude keywords, and the runner compares the resulting decisions with each fixture expected label.

Run the matrix:

```sh
node --experimental-strip-types src/evalmatrix.ts matrix.ini --out report.md
```

A prompt file looks like this:

```text
label: refund
include: refund, failed
exclude: test
```

`matrix.ini` lists `[fixture:name]` sections with `path` and `[prompt:name]` sections with `path`. Run tests with `npm test`.

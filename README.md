# Tiny Dashboard

A tiny judgment-first dashboard/CLI for messy business input.

Paste raw CSV or notes and get:

- 3 useful insights
- 2 key risks
- 1 recommended action

## Run the dashboard

```bash
npm install
npm run dev
```

## Run the CLI

```bash
# pass inline notes
npm run cli -- "revenue up 12% churn down 2% support tickets up 20%"

# from file
npm run cli -- --file ./sample.csv

# from stdin
type notes.txt | npm run cli --
```

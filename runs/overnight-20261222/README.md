# Night Shift · December 22, 2026

[Morning report](morning.md) · [29 scheduled checks](shift.jsonl) · [292 workflow events](events.jsonl) · [Detailed findings](evidence.json) · [Repair proof](repair.json)

Release Rehearsal ran on [d1b4c69](https://github.com/nirmit2867/release-rehearsal/commit/d1b4c692f46395ca2644296cd66d2ec2a0daa41f) from **00:14:27 to 07:14:40 IST**, December 22. Logs use UTC, so the first timestamp falls on December 21. The supervisor scheduled a job every 15 minutes, including both endpoints. The first job start to final completion spans **25,212.686 seconds**. The jobs themselves took **481.378 seconds** in total. The remaining time was between scheduled checks.

| Result | Count | What happened |
| --- | ---: | --- |
| Repair verified | 1 | A clean consumer install failed on the original Shift Clock archive. Adding `dist/format.js` made the second clean install pass. [Draft PR #1](https://github.com/nirmit2867/release-rehearsal/pull/1) already existed. The system checked its contents and the gates for head `d737ce4`. |
| Healthy | 23 | No review hold for the contract being inspected. |
| Held | 5 | Four migration checks and one additional RxJS type-resolution check required human review. |
| Failed or skipped | 0 | All 29 slots completed. No result was reused. |

## What needs attention

- **React Redux** narrowed peer ranges. Check the application's React, Redux and type package versions.
- **RxJS** lost declaration resolution for four tested paths under our NodeNext configuration. Reproduce in the target application's TypeScript configuration.
- **Preact** introduced a renderer peer range. Check whether the application uses that integration.
- **date-fns** changed its Node engine declaration. Test the oldest runtime the application supports.

The seven external comparisons use [pinned historical releases](../../src/pins.json) and inspect archive contents without running upstream code. A hold identifies a compatibility question. It does not establish an upstream defect.

## What the agents did

Omega coordinated the sample inspection, repair proposal and verification. Each external package received three static resolution checks and a migration workflow with one Tirion review. Gemini 3.1 Flash-Lite returned nine successful responses across ten application-level attempts, including a retry in the first job. The overnight run had **zero worker recoveries**. The demo's interruption is a separate, deliberately interrupted recovery test.

## Verify locally

Run from the repository root with Node 24. No credentials or network access are needed.

```sh
node runs/overnight-20261222/verify.mjs
```

The verifier checks internal consistency, timing, outcomes and event counts. The original dashboard exports are [morning.md](morning.md), [morning.html](morning.html), [shift.jsonl](shift.jsonl) and [evidence.json](evidence.json). Download the folder together to use the HTML report's relative links. The event file is a projection of timestamps, slot numbers, workflow steps, agent roles and event names. The repair proof combines the consumer evidence and the subsequent PR check. Credentials, model conversations, local paths, process identifiers, raw checkpoints and SQLite journals are omitted.

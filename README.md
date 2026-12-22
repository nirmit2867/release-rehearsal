# Release Rehearsal

Shift Clock’s source tests pass even when its documented npm subpath fails for consumers. Release Rehearsal tests the actual tarball, asks two Omega agents to diagnose and repair a packaging mistake, then installs the result in a second clean directory. A human reviews the proposed change. It never publishes to npm or merges branches.

## Overnight evidence

[Read the overnight report and verify the log](runs/overnight-20261222/README.md) · [29-job ledger](runs/overnight-20261222/shift.jsonl) · [Workflow events](runs/overnight-20261222/events.jsonl)

On December 22, 2026, the unattended monitor ran for **7 h 00 m 13 s**. It scheduled 29 distinct jobs at 15-minute intervals, with **1 verified repair, 23 healthy checks and 5 review holds**. The overnight worker never crashed. The recovery demonstration is a separate test.

## Release candidate comparisons

The portfolio tests seven genuine prereleases from the public npm registry against pinned, earlier stable releases. They are historical comparisons. The repository does not claim to own these projects or to predict the current release status of upstream packages.

| Package | Baseline | Candidate | Consumer entry points |
| --- | --- | --- | --- |
| [react](https://www.npmjs.com/package/react/v/19.0.0-rc.1) | 18.3.1 | 19.0.0-rc.1 | `.`, `./jsx-runtime`, `./jsx-dev-runtime` |
| [redux](https://www.npmjs.com/package/redux/v/5.0.0-rc.1) | 4.2.1 | 5.0.0-rc.1 | `.` |
| [vue](https://www.npmjs.com/package/vue/v/3.6.0-rc.20) | 3.5.22 | 3.6.0-rc.20 | `.`, `./server-renderer`, `./compiler-sfc` |
| [preact](https://www.npmjs.com/package/preact/v/11.0.0-rc.2) | 10.26.4 | 11.0.0-rc.2 | `.`, `./hooks`, `./compat`, `./jsx-runtime` |
| [react-redux](https://www.npmjs.com/package/react-redux/v/9.0.0-rc.0) | 8.1.3 | 9.0.0-rc.0 | `.` |
| [date-fns](https://www.npmjs.com/package/date-fns/v/3.0.0-rc.2) | 2.30.0 | 3.0.0-rc.2 | `.`, `./format`, `./parseISO`, `./locale` |
| [rxjs](https://www.npmjs.com/package/rxjs/v/7.0.0-rc.3) | 6.6.7 | 7.0.0-rc.3 | `.`, `./operators`, `./ajax`, `./testing` |

### Preview the real archives

On Node 24 with npm and Git, run the following from a fresh checkout. Each new preview needs a unique ID.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run catalog:prepare
npm.cmd run shift -- catalog-check --portfolio --short --offline --drill
npm.cmd run dashboard
```

[Open the dashboard](http://127.0.0.1:4173/?run=catalog-check) to inspect the 29-job preview. The preparation step downloads only the 14 pinned tarballs, checks their SHA-512 integrity and manifest identities, then caches them locally. Offline runs read the verified cache and use local decisions. The optional drill interrupts the first worker and resumes the saved verification. The preview uses no seven-hour timer.

Each package gets four separate Omega workflows. The first three use TypeScript NodeNext resolution against an in-memory filesystem for ESM, CommonJS and bundled declarations. A missing target or a lost declaration raises a hold. Packages with no bundled declarations in either release are identified separately. The fourth compares peer ranges, Node requirements, module format and public export keys. It rechecks the earlier contracts and gives the reviewer a full, fresh comparison. A policy hold always overrides an optimistic model recommendation. The dashboard shows selected public paths, archive file counts and next steps. These static checks cannot establish runtime behavior, semver compatibility or the correctness of exported code. No upstream scripts or modules are executed, patched or published.

A short live rehearsal with `npm.cmd run shift -- rc-preflight --portfolio --short --drill` covers Redux and React Redux in eight jobs, capped at three application-level model calls. The live reviewer receives a bounded comparison of public package metadata. The provider can recommend pinning, testing or trialling an upgrade. Only validated, structured advice is recorded. No raw model text is published. The external checks remain read-only and cannot be combined with `--publish`.

## See it in three commands

After installing dependencies with `npm.cmd ci --ignore-scripts` on Node 24, run the following in PowerShell. Use a fresh shift name each time.

```powershell
npm.cmd run check
npm.cmd run shift -- seven-cases --offline --suite --drill
npm.cmd run dashboard
```

Open [the local dashboard](http://127.0.0.1:4173/?run=seven-cases). The suite runs seven real npm pack and clean-install probes with scripted model responses. The optional drill kills each worker after the proposed change is checked. Omega resumes from the durable checkpoint. Select a row to inspect the package contents, recovery timeline and evidence. The UI refreshes every 3.5 seconds.

| Scenario | Expected decision |
| --- | --- |
| Missing compiled JS | Include the compiled format module |
| Wrong export | Redirect the mistyped subpath to the existing file |
| Missing declarations | Include the declaration and verify TypeScript resolution |
| Missing stylesheet | Include and read the CSS through its public subpath |
| Incorrect behavior | Block the change when consumer assertions fail |
| Ambiguous manifest | Block a repair that needs more than one edit |
| Healthy | Leave the tarball unchanged |

All variants are created in memory from the Shift Clock sample. The tracked sample keeps its original packaging bug for repeatable demonstrations. The suite is offline and restricted to this sample.

## First run on Windows

Use Node 24 with npm and Git. Run these commands from the repository root in PowerShell. On a fresh checkout, install dependencies with `npm.cmd ci --ignore-scripts` first.

```powershell
npm.cmd run check
npm.cmd test
npm.cmd start -- run first-pass --offline
Start-Process .\runs\first-pass\report.html
npm.cmd run branch -- first-pass
git diff main rehearsal/offline-first-pass
```

Use a fresh ID for every new run. The offline path uses scripted replies from a test provider with the real Omega runtime. Compilation, packing, installation, consumer checks, checkpoints and branch creation all execute locally. The repair branch contains only an addition to the npm files list. Creating it verifies the tested tarball again and leaves your checkout on its current branch.

## Live agent access

Install [Tirion](https://github.com/tirioncode/tirion#install) on PATH or use the local Windows installation in this workspace. Authenticate in your terminal. Choose ChatGPT sign-in or configure your Gemini key locally. Both Omega agents use the same Tirion CLI as their model provider. Each prompt runs in a fresh temporary directory with fail-on-ask permissions. A live run sends the packed file list, public export map, error summary and inspector finding to the configured model provider.

```powershell
& '.\.local\tirion\tirion.exe' auth login --setup
& '.\.local\tirion\tirion.exe' auth status
npm.cmd run provider
npm.cmd start -- run live-check
Start-Process .\runs\live-check\report.html
```

The provider probe asks for a small JSON reply from the configured model in an isolated worker directory. For Gemini, select Google Gemini API in Tirion setup and save the key in the User credential store. Each agent is limited to one model request per turn with tools disabled. Use this first live check to validate your provider before scheduling a shift. A failed provider call stops that workflow. Fix the provider and resume with the original ID if the checkpoint is valid. Inspect the log before retrying. Never share credentials, raw checkpoints, journal files or complete model transcripts.

## Recovery drill

```powershell
npm.cmd start -- run drill01 --offline --drill
```

When `drill.pause` appears, press Ctrl+C during the 45-second window. Then run the following commands.

```powershell
npm.cmd start -- resume drill01
Get-Content .\runs\drill01\events.jsonl
Start-Process .\runs\drill01\report.html
```

Check that the resume event names `verify`, with a single original consumer check and a single proposal. The automated recovery test kills its own child process at that checkpoint and checks the resumed history. For a live drill omit `--offline` at creation. Run the drill separately from the unattended shift.

## Morning handover

```powershell
npm.cmd run shift -- preview --offline
Get-Content .\runs\preview\morning.md
```

The preview runs one offline pass. For a bounded live test, authenticate Tirion and GitHub CLI, then run `npm.cmd run shift -- quick-live --short --drill`. It runs two scheduled checks with at most three application-level Tirion calls. This drill interrupts the first worker after the proposal and verifies that the second check can reuse the evidence. The portfolio defaults to Gemini 3.1 Flash-Lite, which passed the two-package live test. The single-package scheduler defaults to Gemini 3.5 Flash-Lite. Set `RR_MODEL` before creating the shift to choose a different Gemini model. This setting leaves the Tirion profile unchanged.

### Full shift

Only start the seven-hour run once access, cost and machine power settings are confirmed. `npm.cmd run shift -- night01 --portfolio` schedules 29 distinct jobs including both endpoints, every 15 minutes. The first job exercises Shift Clock. Each subsequent hour covers one external RC in four slots. There are two model calls for the local repair and one migration review per package under normal conditions. The shift has a ten-call application budget. Model failures are recorded and the deterministic jobs continue. Omitting `--portfolio` retains the original single-sample monitor. Leave the machine awake, connected and powered. Late slots are skipped, never backfilled with invented timestamps. An interrupted supervisor can restart with `npm.cmd run shift -- night01 --resume`. The saved schedule keeps its original start and missed slots remain visible. A resumed schedule cannot establish continuous uptime by itself.

- The scheduler reuses a verified or conclusive result for an unchanged fingerprint, then rechecks the draft PR and exact commit. It keeps a ten-call budget on live shifts. Each charge is written before invoking Tirion. The counter measures CLI calls, and a provider or CLI can retry network requests internally. Daily quota signals suppress further model calls in that shift.
- A crashed worker gets one restart from its Omega checkpoint. The scheduler saves state before launching it. A failed or unavailable remote gate never authorizes review.
- The default checks use the existing draft PR. Only the explicit `--publish` option can push a repair branch and create a draft on the configured original repository. A clean main checkout and a verified live sample are required. Existing drafts are reused. The offline suite never creates a remote branch.
- Each shift produces `morning.html`, `morning.md`, `shift.jsonl` and an allowlisted `evidence.json`. The evidence export includes fingerprints, Git revisions, exact PR checks, timing and request counts. Review it before sharing. Keep private journals and raw provider output out of submissions.

### Tests and quality

Run `npm.cmd run coverage` for Node tests and LCOV. After the seven-case demo, use `npm.cmd run test:ui` with Chrome installed. Set `BROWSER_CHANNEL=msedge` for Edge and `TEST_SHIFT` to change the suite ID. The browser tests inspect four viewport sizes, filters, drill-downs and report routes. Set `TEST_PORTFOLIO` to the finished offline portfolio ID to also check grouped reports, real package findings and the read-only evidence endpoints. The dashboard is a read-only loopback server.

GitHub Actions reports Node coverage in the job summary. SonarQube Cloud uses Automatic Analysis by default, so this coverage does not appear in Sonar. To migrate later, disable Automatic Analysis, provision the GitHub Actions secret `SONAR_TOKEN` for this repository and set the Actions variable `SONAR_CI` to `true`. The pinned scanner only runs in that mode. Keep credentials out of source and logs.

## Scope and evidence

- Only the trusted, dependency-free Shift Clock sample is executed. Its compiled source and consumer execute on your computer. npm lifecycle scripts are disabled during offline pack and install. Remote review is limited to the original format-module repair.
- `runs/ID/events.jsonl` contains UTC timestamps and checkpoints. `before.json` and `after.json` record exit status, packed paths, integrity and consumer evidence. `report.html` displays the run, and `result.json` records the local decision. A rejected proposal has no retest. A correct tarball can pass without a repair.
- The normal CLI saves a proposal inside the run. `npm.cmd run branch -- ID` is a separate review step for a verified repair. The command uses a temporary Git index, rechecks the tarball and reuses the same branch on retry. It requires a committed sample.
- After a live branch is published and analyzed separately, run `npm.cmd run gate -- ID OWNER/REPO FULL_COMMIT_SHA` from the original candidate checkout with authenticated GitHub CLI. It checks the local branch receipt, sample contents and matching GitHub Actions test and SonarQube checks. Pending, missing, stale and failed checks block approval. Read `gate.json` for the point-in-time decision. Rerun it before review. The GitHub workflow runs tests. SonarQube Cloud must be connected separately.
- Local logs, generated reports and credentials are ignored. For a submission, deliberately include only reviewed, sanitized evidence of a genuine live run. Retain accurate tool attribution and footage of actual development and recovery.

## Development record

Codex built the initial local implementation and tests. Tirion drafted the archive reader, resolver, compatibility policy, inspection flow, grouped summary, scheduler, reconciliation logic, dashboard API, timeline and several test suites for the upgrade. Codex reviewed, corrected and integrated these changes and implemented the package variants, supervisor, reporting and dashboard design. The live provider adapter targets Tirion, while Omega runs the workflow in both modes. Offline runs are development checks. Night Shift requires Tirion as the primary development tool, a real unattended run, a public repository, a passing event quality gate on main, a demo and feedback. See the [official rules](https://www.wemakedevs.org/hackathons/nightshift/rules).

MIT licensed.

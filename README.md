# Release Rehearsal

Shift Clock’s source tests pass even when its documented npm subpath fails for consumers. Release Rehearsal tests the actual tarball, asks two Omega agents to diagnose and repair one class of packaging mistake, then installs the result in a second clean directory. A human reviews the proposed change. The tool has no publish or merge command.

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

The preview runs one offline pass. For the seven-hour live schedule use `npm.cmd run shift -- night01` after checking provider access and cost. Leave the machine powered, connected and awake. The scheduler starts 29 independent checks at 15-minute intervals including both endpoints, with up to two model calls per pass. Three consecutive failed workers stop the schedule. The run ledger retains each attempt, and the handover groups repeated outcomes. A worker can resume by its own ID. An interrupted shift requires a new uninterrupted window for the hackathon.

## Scope and evidence

- Only run against this trusted, dependency-free TypeScript sample. Its compiled source and consumer execute on your computer. npm lifecycle scripts are disabled during offline pack and install. The runner supports the root and format modules and a single allowed manifest addition.
- `runs/ID/events.jsonl` contains UTC timestamps and checkpoints. `before.json` and `after.json` record exit status, packed paths, integrity and consumer evidence. `report.html` displays the run, and `result.json` records the local decision. A rejected proposal has no retest. A correct tarball can pass without a repair.
- The normal CLI saves a proposal inside the run. `npm.cmd run branch -- ID` is a separate review step for a verified repair. The command uses a temporary Git index, rechecks the tarball and reuses the same branch on retry. It requires a committed sample.
- After a live branch is published and analyzed separately, run `npm.cmd run gate -- ID OWNER/REPO FULL_COMMIT_SHA` from the original candidate checkout with authenticated GitHub CLI. It checks the local branch receipt, sample contents and matching GitHub SonarCloud check. Pending, missing, stale and failed checks block approval. Read `gate.json` for the point-in-time decision. Rerun it before review. The GitHub workflow runs tests. SonarQube Cloud must be connected separately.
- Local logs, generated reports and credentials are ignored. For a submission, deliberately include only reviewed, sanitized evidence of a genuine live run. Retain accurate tool attribution and footage of actual development and recovery.

## Development record

Codex built the initial local implementation and tests. The live provider adapter targets Tirion, while Omega runs the workflow in both modes. Offline runs are development checks. Night Shift requires Tirion as the primary development tool, a real unattended run, a public repository, a passing event quality gate on main, a demo and feedback. See the [official rules](https://www.wemakedevs.org/hackathons/nightshift/rules).

MIT licensed.

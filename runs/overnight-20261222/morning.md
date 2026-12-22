# Morning report · nightshift-20261222

Live · Tirion × Omega

2026-12-21T18:44:27.650Z → 2026-12-22T01:44:40.448Z

29 checks · 1 verified · 5 held · 10 / 10 requests · 0 reused · 0 recovered

Review the draft and confirm the checked commit before merging.

| Package | Upgrade | Checks | Risks | Priority | Advice |
| --- | --- | --- | --- | --- | --- |
| react | 18.3.1 → 19.0.0-rc.1 | 4/4 | 0 | migration · New export keys | Tirion · test |
| redux | 4.2.1 → 5.0.0-rc.1 | 4/4 | 0 | import · . | Tirion · test |
| vue | 3.5.22 → 3.6.0-rc.20 | 4/4 | 0 | import · . | Tirion · test |
| preact | 10.26.4 → 11.0.0-rc.2 | 4/4 | 1 | migration · New export keys | Tirion · test |
| react-redux | 8.1.3 → 9.0.0-rc.0 | 4/4 | 6 | migration · peer-dependency-change:@types/react | Tirion · test |
| date-fns | 2.30.0 → 3.0.0-rc.2 | 4/4 | 1 | migration · engines.node | Tirion · test |
| rxjs | 6.6.7 → 7.0.0-rc.3 | 4/4 | 4 | types · . | Tirion · test |

| Candidate | Result | Gate | PR head | Notes |
| --- | --- | --- | --- | --- |
| sample | verified | passed | d737ce427f |  |
| react-import | healthy | read-only | — |  |
| react-require | healthy | read-only | — |  |
| react-types | healthy | read-only | — |  |
| react-migration | healthy | read-only | — |  |
| redux-import | healthy | read-only | — |  |
| redux-require | healthy | read-only | — |  |
| redux-types | healthy | read-only | — |  |
| redux-migration | healthy | read-only | — |  |
| vue-import | healthy | read-only | — |  |
| vue-require | healthy | read-only | — |  |
| vue-types | healthy | read-only | — |  |
| vue-migration | healthy | read-only | — |  |
| preact-import | healthy | read-only | — |  |
| preact-require | healthy | read-only | — |  |
| preact-types | healthy | read-only | — |  |
| preact-migration | blocked | read-only | — |  |
| react-redux-import | healthy | read-only | — |  |
| react-redux-require | healthy | read-only | — |  |
| react-redux-types | healthy | read-only | — |  |
| react-redux-migration | blocked | read-only | — |  |
| date-fns-import | healthy | read-only | — |  |
| date-fns-require | healthy | read-only | — |  |
| date-fns-types | healthy | read-only | — |  |
| date-fns-migration | blocked | read-only | — |  |
| rxjs-import | healthy | read-only | — |  |
| rxjs-require | healthy | read-only | — |  |
| rxjs-types | blocked | read-only | — |  |
| rxjs-migration | blocked | read-only | — |  |

https://github.com/nirmit2867/release-rehearsal/pull/1

[Evidence](evidence.json) · [Check log](shift.jsonl)

# Shift Clock

Use the root export for elapsed minutes and the format subpath for a compact shift duration.

```js
import { elapsedMinutes } from "@rehearsal/shift-clock";
import { formatDuration } from "@rehearsal/shift-clock/format";

formatDuration(elapsedMinutes("2026-12-21T23:45Z", "2026-12-22T06:05Z")); // 6h 20m
```

This local release candidate deliberately omits a compiled file from its npm package. Its source tests pass. Pack it and check the example from a clean consumer to reproduce the discrepancy.

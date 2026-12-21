import { catalog } from "./catalog.ts";
import { loadArtifact } from "./registry.ts";

for (const pair of catalog) {
  for (const pin of [pair.base, pair.rc]) {
    const { files } = await loadArtifact(pair.name, pin, false);
    console.log(pair.name + "@" + pin.version, files.size, "verified files");
  }
}

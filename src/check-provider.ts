import { askTirion } from "./model.ts";

try {
  const answer = await askTirion('Return only this JSON object without tools or Markdown: {"ready":true}');
  if (answer.ready !== true) throw new Error("The model did not return the requested check result.");
  console.log("Tirion returned valid JSON from the configured model in an isolated worker directory.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Provider check failed.");
  process.exitCode = 1;
}

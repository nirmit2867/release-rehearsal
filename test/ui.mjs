import { chromium } from "playwright-core";
import { createDashboard } from "../src/dashboard.ts";
import { once } from "node:events";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const server = createDashboard(process.cwd());
server.listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const base = "http://127.0.0.1:" + server.address().port;
const errors = [];
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  mkdirSync("work", { recursive: true });
  const id = process.env.TEST_SHIFT || "seven-cases";
  for (const width of [1440, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 940 });
    await page.goto(base + "/?run=" + encodeURIComponent(id));
    await page.locator(".chosen").waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      "overflow at " + width,
    );
    await page.screenshot({ path: "work/dashboard-" + width + ".png", fullPage: true });
    assert.equal(await page.locator("button.row").count(), 7);
    await page.locator("#filter").selectOption({ label: "Blocked" });
    assert.equal(await page.locator("button.row").count(), 2);
    await page.locator("#filter").selectOption("");
    await page.locator("button.row").nth(3).click();
    assert.match(await page.locator("#detail").innerText(), /style.css/);
    await page.getByRole("button", { name: "Activity", exact: true }).click();
    await page.locator("#rows .timeline").first().waitFor();
    await page.getByRole("button", { name: "Evidence", exact: true }).click();
    for (const a of await page.locator("#rows a,#links a").all()) {
      const res = await page.request.get(base + (await a.getAttribute("href")));
      assert.ok(res.ok());
    }
    console.log("Verified", width);
  }
  if (process.env.TEST_LIVE) {
    await page.locator("#history").selectOption(process.env.TEST_LIVE);
    await page.locator("#detail a").first().waitFor();
    assert.match(await page.locator("#detail").innerText(), /PR #1/);
    await page.screenshot({ path: "work/live.png", fullPage: true });
  }
  if (process.env.TEST_PORTFOLIO) {
    const rc = process.env.TEST_PORTFOLIO;
    for (const width of [1440, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 940 });
      await page.goto(base + "/?run=" + encodeURIComponent(rc));
      await page.locator(".chosen").waitFor();
      assert.equal(await page.locator("button.row").count(), 29);
      await page.getByRole("button", { name: "redux", exact: true }).click();
      assert.equal(await page.locator("button.row").count(), 4);
      await page.getByRole("button", { name: "All packages", exact: true }).click();
      await page.locator("#filter").selectOption({ label: "Blocked" });
      await page.locator("button.row", { hasText: "react-redux" }).last().click();
      assert.match(await page.locator("#detail").innerText(), /Peer range · react/);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        "portfolio overflow " + width,
      );
      await page.screenshot({ path: "work/rc-" + width + ".png", fullPage: true });
      await page.getByRole("button", { name: "Evidence", exact: true }).click();
      for (const a of await page.locator("#rows a,#links a").all()) {
        const res = await page.request.get(base + (await a.getAttribute("href")));
        assert.ok(res.ok());
      }
      const resp = await page.request.get(base + "/evidence/" + rc + "/evidence.json");
      const body = await resp.json();
      assert.equal(body.packages.length, 7);
      assert.equal(body.summary.checks, 29);
      assert.ok(body.packages.every((p) => p.checked === 4));
      await page.goto(base + "/evidence/" + rc + "/morning.html");
      assert.equal(await page.locator("table").first().locator("tbody tr").count(), 7);
      console.log("Verified release portfolio", width);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  console.log(errors);
  await browser.close();
  server.close();
}

import { createServer } from "node:http";
import { chromium, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { DateTime } from "luxon";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

const dist = fileURLToPath(new URL("./dist/", import.meta.url));
const policy = readFileSync(dist + "_headers", "utf8").match(/Content-Security-Policy: (.*)/)[1];
expect(policy).toContain("frame-src http://localhost:3000;");
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const file = path.endsWith("/") ? path + "index.html" : path;
  const types = { css: "text/css", js: "application/javascript", svg: "image/svg+xml", html: "text/html" };
  if (!/^\/[a-z/-]+\.(css|js|svg|html)$/.test(file)) return res.writeHead(404).end();
  res.setHeader("Content-Security-Policy", policy);
  res.setHeader("Content-Type", types[file.split(".").pop()]);
  res.end(readFileSync(dist + file));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const site = "http://127.0.0.1:" + server.address().port;
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    page.setDefaultTimeout(20000);
    const start = DateTime.now().setZone("America/Chicago").plus({ days: 2 }).startOf("day").plus({ hours: 10 });
    let booking;
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === site) return route.continue();
      if (url.origin !== "http://localhost:3000") return route.abort();
      if (url.pathname.endsWith("/chat")) return route.fulfill({ body: "Mock pumping reply" });
      if (url.pathname.endsWith("/slots")) {
        expect(url.searchParams.get("zip")).toBe("76051");
        return route.fulfill({ json: { timezone: "America/Chicago", slots: [
          { start: start.toISO(), end: start.plus({ minutes: 90 }).toISO() },
        ] } });
      }
      if (url.pathname.endsWith("/book")) {
        booking = route.request().postDataJSON();
        return route.fulfill({ status: 201, json: { appointment: { id: "demo" }, reference: "DEMO1234" } });
      }
      return route.request().method() === "GET" ? route.continue() : route.abort();
    });
    for (const path of ["/owners/", "/inspection/", "/repair-estimate/", "/pumping/", "/"]) {
      await page.goto(site + path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await expect(page.locator("footer")).toContainText("fictional demo");
      await expect(page.locator("nav button")).toBeDisabled();
    }
    await page.screenshot({ path: `/tmp/lone-star-${width}.png`, fullPage: true });
    await page.locator("[data-tool=chat]").click();
    const chat = page.frameLocator('iframe[src$="/chat/lone-star-septic"]');
    await expect(chat.getByRole("heading")).toContainText("Lone Star Septic", { timeout: 45000 });
    await expect(async () => {
      await chat.getByLabel("Message").fill("");
      await chat.getByLabel("Message").fill("How much is pumping?");
      await expect(chat.getByText("Send", { exact: true })).toBeEnabled({ timeout: 1000 });
    }).toPass({ timeout: 20000 });
    await chat.getByText("Send", { exact: true }).click();
    await expect(chat.getByRole("log")).toContainText("Mock pumping reply");
    await page.getByText("Close", { exact: true }).click();
    await page.locator("[data-tool=book]").click();
    const form = page.frameLocator('iframe[src$="/book/lone-star-septic"]');
    // The server-rendered service buttons can appear before React attaches handlers.
    await expect(async () => {
      if (!await form.getByLabel("ZIP code").isVisible())
        await form.getByRole("button", { name: /septic pumping/i }).click({ timeout: 2000 });
      await expect(form.getByLabel("ZIP code")).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30000 });
    await form.getByLabel("ZIP code").fill("76051");
    await form.getByText("Show times").click();
    await form.getByRole("button", { name: /10:00/ }).click();
    await form.getByLabel("Name").fill("Alex Demo");
    await form.getByLabel("Phone").fill("8175550142");
    await form.getByRole("button", { name: "Book", exact: true }).click();
    await expect(form.getByText(/Your reference is DEMO1234/)).toBeVisible();
    expect(booking).toMatchObject({ name: "Alex Demo" });
    await page.close();
    console.log(`Passed demo at ${width}px`);
  }
} finally {
  server.close();
  await browser.close();
}

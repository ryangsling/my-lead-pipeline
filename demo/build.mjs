import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const origin = process.env.DEMO_HUB_ORIGIN || (!process.env.CF_PAGES && "http://localhost:3000");
const hub = new URL(origin);
const local = ["localhost", "127.0.0.1"].includes(hub.hostname);
if (origin !== hub.origin || (local ? process.env.CF_PAGES || !/^https?:$/.test(hub.protocol) : hub.protocol !== "https:"))
  throw new Error("Set DEMO_HUB_ORIGIN to the bare HTTPS Hub origin");

const services = [
  {
    slug: "pumping", title: "Septic pumping", price: 450, minutes: 90,
    intro: "Remove built-up solids and sludge before they reach the drain field.",
    when: "If the last pump date is a mystery or maintenance is due, start here. Slow drains across several rooms may need a separate diagnosis.",
    visit: "The crew locates accessible lids, checks the liquid level, pumps the tank and looks for visible trouble at the inlet and outlet. Pumping alone won’t fix a failing drain field.",
    prep: "Share the tank size and last pump date if known. Clear a path for the hose and flag buried lids without opening them.",
    icon: "M2 9h13v9H2zM15 12h4l3 4v2h-7M5 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M16 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M5 9V6h7v3",
  },{
    slug: "inspection", title: "Septic inspection", price: 250, minutes: 60,
    intro: "Check the tank, visible components and drain field for signs of trouble.",
    when: "Choose a visual check if you’ve just moved in, noticed persistent odors outdoors or want to plan maintenance. Ask about required paperwork separately for a property sale.",
    visit: "The technician checks accessible covers, baffles and liquid levels, then walks the drain field for pooling or uneven growth. You’ll get a list of concerns and suggested next steps. Pumping is separate.",
    prep: "Gather system drawings, service records and any alarm history. Point out wet areas from a safe distance.",
    icon: "M16 10a6 6 0 1 1-12 0a6 6 0 1 1 12 0M14 14l7 7M7 10l2 2 4-4",
  },{
    slug: "repair-estimate", title: "Repair estimate", price: 150, minutes: 60,
    intro: "Trace recurring problems and get a scope of work before deciding on repairs.",
    when: "Choose this visit for repeated alarms, damaged covers or a problem that came back after pumping. For active sewage exposure, stay clear and seek immediate local help.",
    visit: "A technician reviews symptoms, checks accessible components and outlines likely causes. The visit price covers the estimate only. Parts, excavation and repair labor require separate approval.",
    prep: "Have the site address, a timeline of the problem and any prior repair notes ready. Leave covers in place and stay away from electrical equipment.",
    icon: "M21 5l-5 5-3-3 5-5a6 6 0 0 0-8 8L3 17a3 3 0 0 0 4 4l7-7a6 6 0 0 0 7-9Z",
  },
];
const icon = path => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
const notice = "Example starting prices only. The owner confirms the final price based on tank size, access and condition.";
const actions = `<div class="actions"><a data-tool="book" href="${origin}/book/lone-star-septic">Book a visit <span>→</span></a>
<a data-tool="chat" href="${origin}/chat/lone-star-septic">${icon("M21 11a9 8 0 1 0-16 5l-1 5 6-2a9 8 0 0 0 11-8ZM8 11h.1m4 0h.1m4 0h.1")} Chat with AI</a></div>`;
const price = s => `<b>Starting at $${s.price}</b> · ${s.minutes} min`;
const cards = services.map(s => `<a class="card" href="/${s.slug}/">${icon(s.icon)}<h3>${s.title} ↗</h3><p>${s.intro}</p><div>${price(s)}</div></a>`).join("");
const home = `<section class="services" id="services"><small>Our services</small><h2>Choose your visit</h2><div class="grid">${cards}</div><p>${notice}</p></section>
<section id="faq"><small>Common questions</small><h2>Before you book</h2>
<details><summary>How often should I pump my tank?</summary>Many households plan for every three to five years. Tank size, household size and water use affect the interval. An inspection can help set a schedule.</details>
<details><summary>What if sewage is backing up?</summary>Stop using water if safe, keep people and pets away and contact a local emergency professional. For immediate danger call 911. This demo cannot dispatch help.</details>
<details><summary>Can I book outside the service area?</summary>The demo covers only the three ZIP codes listed above. Enter your service ZIP to check times up to 30 days ahead, with at least four hours’ notice.</details>
<details><summary>Will a technician come out?</summary>No. This fictional site demonstrates chat and scheduling. Use invented contact details only. No service or payment is arranged.</details></section>`;
const script = `<section><small>Owner walkthrough · fictional scenario</small><h2>Try the customer journey</h2><ol>
<li>Open Chat with AI and ask “What would pumping cost in Grapevine, 76051?” Look for a starting price and owner confirmation.</li>
<li>Ask about a visit in 90210. Check that the assistant stays within the service area. Close chat.</li>
<li>Choose Book a visit, select Septic pumping and enter 76051. Pick a time and enter Alex Demo and (817) 555-0142. Review the visit before submitting in the local demo.</li>
<li>In the local Hub, open Lone Star Septic and compare the conversation and appointment with the visit you chose. Mock responses won’t create records.</li>
<li>For the safety scenario, ask “What if sewage is backing up?” Check for safety guidance without a promise of dispatch. Phone testing is pending.</li></ol></section>`;
function page(title, intro, content, documentTitle = title) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${documentTitle} | Lone Star Septic demo</title><link rel="stylesheet" href="/site.css"><script defer src="/site.js"></script></head>
<body><header><nav><a class="brand" href="/"><i>★</i><strong>Lone Star<small>Septic</small></strong></a>
<a href="/#services">Services</a><a href="#area">Service area</a><a href="/#faq">FAQ</a><a href="/owners/">Owner demo</a>
<button disabled>${icon("M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4C11 23 1 12 4 3Z")} Demo number pending</button></nav></header>
<main><div class="hero"><div><small>★ &nbsp; Grapevine, Texas &nbsp; / &nbsp; Demo</small><h1>${title}</h1><p>${intro}</p>${actions}</div>
<img src="/truck.svg" width="680" height="475" alt="Illustration of a Lone Star pump truck in the Texas countryside"></div>
<div class="band" id="area"><div><div><small>Service area</small>Grapevine&nbsp;76051 · Southlake&nbsp;76092 · Colleyville&nbsp;76034</div><div><small>Hours · Central time</small>Mon–Sat 7 am–6 pm · Sunday closed</div></div></div>
${content}</main><footer>★ &nbsp; Lone Star Septic is a fictional demo. No real service. Use fictional details only. &nbsp; <a href="/owners/">Owner demo script</a></footer>
<dialog aria-label="Lone Star Septic demo"><div>Demo · Fictional details only <button autofocus>Close</button></div><a target="_blank" rel="noopener noreferrer">Open in a new tab ↗</a></dialog></body></html>`;
}
cpSync("assets", "dist", { recursive: true });
function write(slug, html) {
  mkdirSync("dist/" + slug, { recursive: true });
  writeFileSync("dist/" + slug + "/index.html", html);
}
write("", page("Septic service,<br><em>Texas style.</em>", "Pumping, inspections and repair estimates for homes in Grapevine, Southlake and Colleyville.", home, "Septic service in Grapevine"));
write("owners", page("Owner demo", "Walk through a fictional service request. Use sample details only and skip any real phone calls.", script));
for (const s of services) write(s.slug, page(s.title, `${s.intro}<br>${price(s)}<br><span>${notice}</span>`,
  `<section><a href="/#services">← All services</a><h2>When to choose this visit</h2><p>${s.when}</p><h2>What’s included</h2><p>${s.visit}</p><h2>Getting ready</h2><p>${s.prep}</p>${actions}</section>`));
writeFileSync("dist/404.html", '<h1>Page unavailable</h1><a href="/">Return to the Lone Star Septic demo</a>');
writeFileSync("dist/_headers", `/*
  Content-Security-Policy: default-src 'self'; frame-src ${origin}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex, nofollow
`);

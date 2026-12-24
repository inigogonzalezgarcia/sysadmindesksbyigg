// The static pages (about, help, FAQ, terms, privacy) and the public ticket pages (tickets/): both languages, the same strict CSP as the app, no inline code,
// and every local link pointing at a file that exists.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const PUB = path.join(__dirname, "..", "public");
const SCENARIOS = require("../public/assets/scenarios.js");
const DOCS = ["about.html", "help.html", "faq.html", "terms.html", "privacy.html"];
// v0.6.2: the public ticket pages (npm run pages) follow the same rules as the static pages
const FAMILY_SLUGS = ["active-directory", "windows-server", "microsoft-365", "intune-endpoint", "linux-devops", "virtualisation-backup-databases", "networking", "hardware-servers"];
const TICKETS = ["tickets/index.html"].concat(FAMILY_SLUGS.map((f) => `tickets/${f}.html`), SCENARIOS.map((sc) => `tickets/${sc.id}.html`));
const PAGES = DOCS.concat(TICKETS);
const read = (f) => fs.readFileSync(path.join(PUB, f), "utf8");
// JSON-LD is the only <script> without src allowed: it is data, never run, so the CSP does not apply to it. Each block must be
// valid JSON; the rest of the page is checked without them.
const LD = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
function withoutJsonLd(h, f) {
  for (const m of h.matchAll(LD)) assert.doesNotThrow(() => JSON.parse(m[1]), f + " JSON-LD parses");
  return h.replace(LD, "");
}
// a local link (about.html, /about, /tickets/, /tickets/ad-lockout, /assets/style.css) -> the file Cloudflare Pages serves for it
function localFile(href) {
  const p = href.replace(/[?#].*$/, "").replace(/^\//, "");
  const tries = p === "" ? ["index.html"] : p.endsWith("/") ? [p + "index.html"] : [p, p + ".html"];
  return tries.find((x) => fs.existsSync(path.join(PUB, x)) && fs.statSync(path.join(PUB, x)).isFile());
}
const CSP = "default-src 'self'; script-src 'self' https://www.googletagmanager.com; style-src 'self'; img-src 'self' data: https://*.google-analytics.com https://www.googletagmanager.com; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; base-uri 'none'; form-action 'none'";

test("every static page has both languages, the strict CSP and no inline code", () => {
  for (const f of PAGES) {
    const h = withoutJsonLd(read(f), f);
    assert.ok(h.includes(`content="${CSP}"`), f + " CSP");
    assert.ok(/<article class="es" lang="es">[\s\S]*<h1>/.test(h), f + " Spanish article");
    // a ticket with its own English page carries only Spanish here, and links to the English URL
    if (h.includes(' data-only="es"')) assert.ok(!h.includes('<article class="en"') && /href="\/en\/tickets\/[a-z0-9-]+" hreflang="en"/.test(h), f + " one language, link to English");
    else assert.ok(/<article class="en" lang="en" id="en">[\s\S]*<h2 class="h1-en">/.test(h), f + " English article (its heading an H2 styled as the H1)");
    assert.ok(h.includes(`<script src="${f.includes("/") ? "/" : ""}assets/doc.js" defer></script>`), f + " doc.js");
    assert.ok(!/<script>(?!<\/script>)/.test(h) && !/<script(?![^>]*\bsrc=)[^>]*>/.test(h), f + " inline script");
    assert.ok(!/\sstyle=|<style/.test(h), f + " inline style");
    assert.ok(!/\son[a-z]+=/.test(h), f + " inline handler");
    assert.ok(!/mailto:/.test(h), f + " no email address");
    assert.ok(h.includes("about.html?tema=sysadmindesks#contacto"), f + " report link");
  }
});

test("local links on the static pages and in the app point at files that exist", () => {
  const files = PAGES.concat(["index.html"]);
  for (const f of files) {
    const h = read(f);
    for (const m of h.matchAll(/(?:href|src)="([^"#:?]+\.(?:html|svg|css|js|png))(?:[#?][^"]*)?"/g)) {
      assert.ok(localFile(m[1]), `${f} -> ${m[1]}`);
      if (f.includes("/")) assert.ok(m[1].startsWith("/"), `${f}: ${m[1]} must be absolute in a subfolder`);
    }
    // clean URLs (v0.6.2): /about, /help, /tickets/<id>... and no link to the .html address of a page
    for (const m of h.matchAll(/href="(\/[^"#?:]*)(?:[#?][^"]*)?"/g)) assert.ok(localFile(m[1]), `${f} -> ${m[1]}`);
    assert.ok(!/href="\/?(?:about|help|faq|terms|privacy)\.html/.test(h), f + " uses clean URLs");
    for (const m of h.matchAll(/href="#([a-z][\w-]*)"/g)) {
      assert.ok(h.includes(`id="${m[1]}"`), `${f} -> #${m[1]}`);
    }
  }
  const order = ["engine", "scenarios", "world", "growth", "app"].map((n) => read("index.html").indexOf(`<script src="assets/${n}.js"></script>`));
  assert.ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), "index.html loads growth.js before app.js");
  const app = fs.readFileSync(path.join(PUB, "assets", "app.js"), "utf8");
  for (const f of DOCS) assert.ok(app.includes(`"/${f.replace(".html", "")}"`), "app links " + f);
  // local links in the app are clean URLs (the projectLinks and REPORT about.html are on the personal website, via SITE)
  assert.ok(!/href: "\/?(?:about|help|faq|terms|privacy)\.html/.test(app) && /const DOCS = \[\["about", "\/about"\]/.test(app), "app uses clean URLs");
});

test("the terms and the privacy policy agree on the minimum age and link to each other", () => {
  assert.ok(read("terms.html").includes("14 años") && read("terms.html").includes("14 years old"));
  assert.ok(read("privacy.html").includes("14 años") && read("privacy.html").includes("at least 14"));
  assert.ok(read("terms.html").includes('href="/privacy"') && read("privacy.html").includes('href="/terms"'));
});

test("analytics events: a short list of names, sent only once analytics is accepted, with nothing personal", () => {
  const vm = require("node:vm");
  const src = fs.readFileSync(path.join(PUB, "assets", "consent.js"), "utf8");
  const run = (stored) => {
    const on = {};
    const doc = { documentElement: { lang: "en", classList: { add() {} } }, cookie: "", title: "t", readyState: "loading", head: { appendChild() {} },
      createElement: () => ({}), addEventListener: (n, f) => { (on[n] = on[n] || []).push(f); } };
    const win = { addEventListener() {} };
    vm.runInNewContext(src, { window: win, document: doc, location: { origin: "o", pathname: "/", hash: "", hostname: "h" }, Date, JSON, Object, String, encodeURIComponent, setTimeout,
      MutationObserver: class { observe() {} }, localStorage: { getItem: () => stored, setItem() {} } });
    [["sign_up", { method: "email", email: "a@b.c" }], ["ticket_solved", { ticket_id: "x", result: "resolved", first_time: "yes" }], ["other", {}], ["constructor", {}]]
      .forEach(([name, params]) => on["sd:event"].forEach((f) => f({ detail: { name, params } })));
    return JSON.parse(JSON.stringify(win.dataLayer.map((a) => Array.from(a)).filter((a) => a[0] === "event" && a[1] !== "page_view")));
  };
  const yes = JSON.stringify({ analytics: true, ts: Date.now() }), no = JSON.stringify({ analytics: false, ts: Date.now() });
  assert.deepEqual(run(yes), [["event", "sign_up", { page_language: "en", method: "email" }],
    ["event", "ticket_solved", { page_language: "en", ticket_id: "x", result: "resolved", first_time: "yes" }]]);
  assert.deepEqual(run(no), []);
  assert.deepEqual(run(null), []);
});

test("cookies: analytics only through consent.js, with a valid or empty ID, on every page", () => {
  const c = fs.readFileSync(path.join(PUB, "assets", "consent.js"), "utf8");
  const id = c.match(/var GA_ID = "([^"]*)";/);
  assert.ok(id && (id[1] === "" || /^G-[A-Z0-9]{6,12}$/.test(id[1])), "GA_ID empty or G-XXXXXXXX");
  assert.ok(c.includes('analytics_storage: "denied"') && c.includes("allow_google_signals: false"), "consent mode denied by default, no signals");
  for (const f of PAGES.concat(["index.html"])) assert.ok(/src="\/?assets\/consent.js"/.test(read(f)), f + " loads consent.js");
  assert.ok(read("privacy.html").includes('id="cookies"') && read("privacy.html").includes("_ga"), "privacy explains the cookies");
});

test("the trial ticket: the same desk in the app and on its pages, and only that one says it needs no account", () => {
  const app = read("assets/app.js");
  const id = app.match(/const TRIAL = "([a-z0-9-]+)"/)[1];
  assert.equal(id, "ad-lockout");
  assert.ok(SCENARIOS.some((s) => s.id === id));
  assert.match(read("tickets/" + id + ".html"), /Practícalo gratis, sin cuenta/);
  assert.match(read("en/tickets/" + id + ".html"), /Practise it free, no account/);
  assert.doesNotMatch(read("tickets/print-queue.html"), /sin cuenta/);
});

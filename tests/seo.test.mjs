// v0.6.2 SEO: the generated pages are up to date (npm run pages), every public page has its canonical, Open Graph and Twitter
// tags, the JSON-LD is valid and the FAQ one matches the visible FAQ, the home page has a static intro, the ticket pages exist
// for every desk and do not give the solution away, and the sitemap lists the clean URLs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build, SCENARIOS, STATIC, SITE, EN_TICKETS, ticketMeta, faqItems, words, FAMILIES, familyOf, roleAnchor } from "../scripts/build-ticket-pages.mjs";
import { TICKET_SEO } from "../scripts/ticket-pages-data.mjs";
import { createRequire } from "node:module";
const { LEVELS } = createRequire(import.meta.url)("../public/assets/levels.js");

const PUB = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const read = (f) => readFileSync(join(PUB, f), "utf8");
const attr = (h, re) => (h.match(re) || [])[1];
const jsonLd = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
// descriptions tuned to a query people really search: aadc-sync for "azure ad connect sync status" (position 2, Nov 2026);
// disk-full, print-queue, dns-intranet and mailbox-full for the command names people search (Nov 2026); tanium-stale-endpoint (Dec 2026)
const SEARCH_TUNED = new Set(["aadc-sync", "vpn-anyconnect", "disk-full", "print-queue", "dns-intranet", "mailbox-full", "intune-bitlocker", "epm-elevation", "citrix-session", "win-temp-profile", "apache-default-page", "ps-inventory-csv", "android-work-profile", "tanium-stale-endpoint", "rdp-nla-denied", "starter-desk-ready", "as400-user-disabled"]);
const PAGES = Object.entries(STATIC).map(([f, m]) => [f, m.path])
  .concat([["equipos.html", "/equipos"], ["tickets/index.html", "/tickets/"]], FAMILIES.map((f) => [`tickets/${f.slug}.html`, "/tickets/" + f.slug]),
    SCENARIOS.map((sc) => [`tickets/${sc.id}.html`, "/tickets/" + sc.id]));

test("the generated pages and head blocks are up to date (npm run pages)", () => {
  for (const [rel, content] of Object.entries(build())) assert.equal(read(rel), content, rel + " is stale: run npm run pages");
});

test("every public page: Spanish title and description, canonical, Open Graph and Twitter card", () => {
  for (const [f, p] of PAGES) {
    const h = read(f);
    const title = attr(h, /<title>([^<]+)<\/title>/), desc = attr(h, /<meta name="description" content="([^"]+)">/);
    assert.ok(title && desc && desc.length <= 160, f + " title and description");
    assert.ok(h.includes('<html lang="es" data-title-en="'), f + " lang es with an English title for doc.js/app.js");
    assert.equal(attr(h, /<link rel="canonical" href="([^"]+)">/), SITE + p, f + " canonical");
    assert.equal(attr(h, /<meta property="og:url" content="([^"]+)">/), SITE + p, f + " og:url");
    for (const k of ["og:type", "og:title", "og:description", "og:image", "og:locale", "og:locale:alternate"]) assert.ok(h.includes(`<meta property="${k}" content="`), f + " " + k);
    assert.ok(h.includes('<meta property="og:locale" content="es_ES">') && h.includes('<meta property="og:locale:alternate" content="en_GB">'), f + " locales");
    assert.ok(h.includes('<meta name="twitter:card" content="summary_large_image">'), f + " twitter card");
    assert.equal(h.match(/<title>/g).length, 1, f + " one title");
  }
  const png = readFileSync(join(PUB, "assets", "og.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], "og.png is 1200x630");
  assert.equal(STATIC["help.html"].title, "Ayuda · cómo practicar soporte IT en SysAdmin Desks");
});

test("JSON-LD: WebApplication on the home page, FAQPage with exactly the visible Spanish FAQ", () => {
  const [site, app] = jsonLd(read("index.html"));
  assert.equal(site["@type"], "WebSite");
  assert.deepEqual(site.alternateName, ["SysAdmin Desks by IGG"]);
  assert.equal(app["@type"], "WebApplication");
  assert.ok(app.alternateName.includes("SysAdmin Desks"));
  assert.equal(app.applicationCategory, "EducationalApplication");
  assert.deepEqual(app.inLanguage, ["es", "en"]);
  assert.equal(app.offers.price, "0");
  assert.equal(app.offers.priceCurrency, "EUR");
  assert.equal(app.isAccessibleForFree, true);
  assert.equal(app.author.name, "Iñigo González García");
  const faq = read("faq.html");
  const [ld] = jsonLd(faq);
  const visible = faqItems(faq);
  const shown = (faq.split('<article class="en"')[0].match(/<details class="faq">/g) || []).length;
  assert.ok(visible.length >= 19 && visible.length === shown, "every Spanish question");
  assert.equal(ld["@type"], "FAQPage");
  assert.deepEqual(ld.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible.map((x) => [x.q, x.a]));
  assert.equal(ld.mainEntity[0].name, "¿Es gratis?");
  for (const f of ["terms.html", "privacy.html"]) assert.equal(jsonLd(read(f)).length, 0, f + " no JSON-LD");
});

test("JSON-LD: /about is an AboutPage with the trail home → about, /help has the trail home → help", () => {
  const [about] = jsonLd(read("about.html"));
  const [page, bc] = about["@graph"];
  assert.equal(page["@type"], "AboutPage");
  assert.equal(page.url, "https://sysadmindesksbyigg.pages.dev/about");
  assert.equal(page.isPartOf["@type"], "WebSite");
  assert.equal(bc["@type"], "BreadcrumbList");
  assert.deepEqual(bc.itemListElement.map((x) => [x.position, x.item]), [[1, "https://sysadmindesksbyigg.pages.dev/"], [2, "https://sysadmindesksbyigg.pages.dev/about"]]);
  const [help] = jsonLd(read("help.html"));
  assert.equal(help["@type"], "BreadcrumbList");
  assert.equal(help.itemListElement[1].item, "https://sysadmindesksbyigg.pages.dev/help");
});

test("JSON-LD: the tickets list is a CollectionPage of every desk, and each ticket page has the trail home → tickets → ticket", () => {
  const [graph] = jsonLd(read("tickets/index.html"));
  const [col, trail] = graph["@graph"];
  assert.equal(col["@type"], "CollectionPage");
  assert.equal(trail["@type"], "BreadcrumbList");
  assert.deepEqual(trail.itemListElement.map((x) => [x.position, x.item]), [[1, "https://sysadmindesksbyigg.pages.dev/"], [2, "https://sysadmindesksbyigg.pages.dev/tickets/"]]);
  assert.equal(col.mainEntity["@type"], "ItemList");
  assert.equal(col.mainEntity.numberOfItems, SCENARIOS.length);
  assert.deepEqual(col.mainEntity.itemListElement.map((x) => x.url), SCENARIOS.map((sc) => "https://sysadmindesksbyigg.pages.dev/tickets/" + sc.id));
  for (const sc of SCENARIOS) {
    const [bc] = jsonLd(read(`tickets/${sc.id}.html`));
    assert.equal(bc["@type"], "BreadcrumbList", sc.id);
    assert.deepEqual(bc.itemListElement.map((x) => x.position), [1, 2, 3, 4]);
    assert.equal(bc.itemListElement[2].item, "https://sysadmindesksbyigg.pages.dev/tickets/" + familyOf(sc.id).slug);
    assert.equal(bc.itemListElement[3].item, "https://sysadmindesksbyigg.pages.dev/tickets/" + sc.id);
    assert.equal(bc.itemListElement[3].name, TICKET_SEO[sc.id].es.crumb || TICKET_SEO[sc.id].es.h1 || sc.title.es);   // the short searched name when there is one
  }
});

test("the counts in words follow the number of desks", () => {
  const n = SCENARIOS.length;
  const es = words(n, "es"), en = words(n, "en");
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  assert.ok(read("index.html").includes(`${cap(es)} tickets, de becario/a a CIO.`));
  assert.ok(read("index.html").includes(`${cap(en)} tickets, from intern to CIO.`));
  assert.ok(read("tickets/index.html").includes(`${cap(es)} tickets de una mesa de soporte de una empresa ficticia, ordenados por puesto`));
  assert.ok(read("tickets/index.html").includes(`${cap(en)} help desk tickets from a fictional company, ordered by role`));
  assert.ok(read("about.html").includes(`Ahora mismo hay ${es} tickets`) && read("about.html").includes(`There are ${en} tickets right now`));
  assert.equal(words(21, "es"), "veintiún"); assert.equal(words(24, "es"), "veinticuatro"); assert.equal(words(31, "es"), "treinta y un");
  assert.equal(words(24, "en"), "twenty-four"); assert.equal(words(30, "en"), "thirty");
  assert.equal(words(100, "es"), "cien"); assert.equal(words(101, "es"), "ciento un"); assert.equal(words(134, "es"), "ciento treinta y cuatro");
  assert.equal(words(101, "en"), "one hundred and one"); assert.equal(words(120, "en"), "one hundred and twenty");
});

test("the home page has a static, bilingual intro with real desks and links, and no inline code", () => {
  const h = read("index.html");
  const intro = h.slice(h.indexOf('<main id="app"'), h.indexOf("</main>"));
  assert.ok(intro.includes("<h1>SysAdmin Desks: simulador gratuito de soporte IT</h1>"), "Spanish H1");
  assert.ok(intro.includes('<article class="en" lang="en" id="en">') && intro.includes("<h2>Qué tickets puedes practicar</h2>"));
  // by role, not every ticket: a link per career level to its section of /tickets/, and none to single tickets
  for (const c of LEVELS.keys()) for (const lang of ["es", "en"]) assert.ok(intro.includes(`href="/tickets/#${roleAnchor(c, lang)}"`), "intro links role " + c + lang);
  assert.ok(!SCENARIOS.some((sc) => intro.includes(`<a href="/tickets/${sc.id}">`)), "the intro does not list every ticket");
  const idx = read("tickets/index.html");
  for (const c of LEVELS.keys()) for (const lang of ["es", "en"]) assert.ok(idx.includes(`<h2 id="${roleAnchor(c, lang)}">`), "tickets index has role section " + c + lang);
  for (const href of ["/about", "/help", "/faq", "/tickets/", "https://inigogonzalezgarcia.github.io/guias.html"]) assert.ok(intro.includes(`href="${href}"`), "intro links " + href);
  const code = h.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "");
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(code) && !/\sstyle=|<style/.test(code) && !/\son[a-z]+=/.test(code), "no inline code");
  assert.ok(read("about.html").includes('<h2 id="tickets">Tickets para practicar</h2>'), "about lists the tickets");
});

// a ticket's two languages: on one page, or on its Spanish and English URLs for the tickets with an English page
const both = (id) => read(`tickets/${id}.html`) + (EN_TICKETS.includes(id) ? read(`en/tickets/${id}.html`) : "");

test("a public page per desk: title, description, CTA, guide, and nothing that gives the ticket away", () => {
  assert.deepEqual(Object.keys(TICKET_SEO).sort(), SCENARIOS.map((s) => s.id).sort(), "SEO copy for every desk and no other");
  const index = read("tickets/index.html");
  for (const sc of SCENARIOS) {
    const h = both(sc.id);
    const m = ticketMeta(sc);
    for (const [lang, t, sufs] of [["es", m.title, [" · práctica de soporte IT", " · práctica IT", " · práctica"]], ["en", m.titleEn, [" · IT support practice", " · IT practice", " · practice"]]]) {
      const base = TICKET_SEO[sc.id][lang].title || sc.title[lang];
      assert.equal(t, base + (sufs.find((x) => base.length + x.length <= 60) || sufs[2]), `${sc.id} ${lang} title suffix`);
    }
    for (const lang of ["es", "en"]) {
      const d = TICKET_SEO[sc.id][lang].desc;
      assert.ok(d.length <= 155, `${sc.id} ${lang} description ${d.length} > 155`);
      // the usual pattern, or a description written for a real search query (Search Console), which still says it is free practice
      const tuned = SEARCH_TUNED.has(sc.id) && (lang === "es" ? /^Practica gratis: .+\.$/ : /^Free practice: .+\.$/).test(d);
      assert.ok(tuned || (lang === "es" ? /^Practica cómo .+ y documentarlo en el ticket\.$/.test(d) : /^Practise how to .+ document it( in the ticket)?\.$/.test(d)), `${sc.id} ${lang} description pattern`);
      assert.ok(TICKET_SEO[sc.id][lang].skills.length >= 3, sc.id + " skills");
      assert.ok(h.includes(`href="/?lang=${lang}#/desk/${sc.id}"`), `${sc.id} ${lang} CTA`);
    }
    assert.ok(h.includes("Practícalo gratis") && h.includes("Practise it free"));
    const plain = h.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    assert.ok(plain.includes(sc.ticket.body.es) && plain.includes(sc.ticket.body.en), sc.id + " the ticket as the requester tells it");
    assert.ok(h.includes(`href="${sc.guide}"`), sc.id + " guide");
    assert.ok(index.includes(`href="/tickets/${sc.id}"`), "index links " + sc.id);
    // no spoilers: the reference solution, the hints, the note elements and the sample note never appear
    const low = plain.toLowerCase();
    // (single words such as end, exit or enable are CLI mode changes and plain English: they give nothing away)
    for (const cmd of sc.solution) if (!/^[a-z]+$/i.test(cmd)) assert.ok(!low.includes(cmd.toLowerCase()), `${sc.id} shows the command ${cmd}`);
    for (const x of sc.hints) for (const l of ["es", "en"]) assert.ok(!plain.includes(x[l]), `${sc.id} shows a hint`);
    for (const n of sc.note) for (const l of ["es", "en"]) assert.ok(!plain.includes(n.label[l]), `${sc.id} shows a note element`);
    for (const l of ["es", "en"]) assert.ok(!plain.includes(sc.sampleNote[l].slice(0, 60)), `${sc.id} shows the sample note`);
  }
});

test("sitemap: clean URLs, a valid lastmod per URL and every ticket page", () => {
  const x = read("sitemap.xml");
  const locs = [...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  for (const [, p] of PAGES) assert.ok(locs.includes(SITE + p), "sitemap has " + p);
  for (const id of EN_TICKETS) assert.ok(locs.includes(`${SITE}/en/tickets/${id}`), "sitemap has /en/tickets/" + id);
  const idx = read("tickets/index.html");
  for (const id of EN_TICKETS) assert.ok(idx.includes(`<a href="/en/tickets/${id}">`), "/tickets/ links /en/tickets/" + id);
  assert.equal(locs.length, PAGES.length + EN_TICKETS.length);
  assert.ok(!x.includes(".html"), "no .html in the sitemap");
  const mods = [...x.matchAll(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)].map((m) => m[1]);
  assert.equal(mods.length, locs.length, "a lastmod per URL");
  assert.ok(mods.every((d) => !Number.isNaN(Date.parse(d)) && d <= new Date().toISOString().slice(0, 10)), "lastmod is a real date, not in the future");
});

test("sitemap-en: exactly the English ticket pages, with the lastmod of the main sitemap, and robots.txt names both", () => {
  const en = read("sitemap-en.xml"), all = read("sitemap.xml");
  const urls = en.match(/<url>.*<\/url>/g);
  assert.deepEqual(urls.map((u) => u.match(/<loc>[^<]*\/en\/tickets\/([^<]+)<\/loc>/)[1]).sort(), [...EN_TICKETS].sort());
  for (const u of urls) assert.ok(all.includes(u), u);
  for (const f of ["sitemap.xml", "sitemap-en.xml"]) assert.ok(read("robots.txt").includes(`Sitemap: ${SITE}/${f}`));
});

test("every ticket page links three related tickets that exist, in both languages", () => {
  for (const sc of SCENARIOS) {
    const html = both(sc.id);
    for (const h of ["<h2>Tickets relacionados</h2>", "<h2>Related tickets</h2>"]) assert.ok(html.includes(h), sc.id + " " + h);
    const links = [...html.matchAll(/<ul class="tk-list tk-related">([\s\S]*?)<\/ul>/g)].map((m) => [...m[1].matchAll(/href="(?:\/en)?\/tickets\/([a-z0-9-]+)"/g)].map((x) => x[1]));
    assert.equal(links.length, 2, sc.id);
    for (const ids of links) {
      assert.equal(ids.length, 3, sc.id);
      for (const id of ids) {
        assert.notEqual(id, sc.id, sc.id + " links itself");
        assert.ok(SCENARIOS.some((s) => s.id === id), sc.id + " → " + id);
      }
    }
  }
});

test("a page per family: every desk in exactly one, a CollectionPage of its desks, linked from the list and from each ticket", () => {
  const slugs = FAMILIES.map((f) => f.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const s of slugs) assert.ok(!SCENARIOS.some((sc) => sc.id === s), s + " clashes with a desk id");
  const index = read("tickets/index.html");
  let total = 0;
  for (const f of FAMILIES) {
    const h = read(`tickets/${f.slug}.html`);
    const desks = SCENARIOS.filter((sc) => familyOf(sc.id) === f);
    assert.ok(desks.length >= 5, f.slug + " has enough tickets");
    total += desks.length;
    for (const lang of ["es", "en"]) assert.ok(f[lang].desc(999).length <= 155, `${f.slug} ${lang} description`);
    const [graph] = jsonLd(h);
    const [col, trail] = graph["@graph"];
    assert.equal(col["@type"], "CollectionPage");
    assert.deepEqual(col.mainEntity.itemListElement.map((x) => x.url).sort(), desks.map((sc) => SITE + "/tickets/" + sc.id).sort());
    assert.deepEqual(trail.itemListElement.map((x) => x.item), [SITE + "/", SITE + "/tickets/", SITE + "/tickets/" + f.slug]);
    for (const sc of desks) {
      assert.ok(h.includes(`href="/tickets/${sc.id}"`), f.slug + " lists " + sc.id);
      assert.ok(read(`tickets/${sc.id}.html`).includes(`<a href="/tickets/${f.slug}">`), sc.id + " links its family");
    }
    assert.ok(index.includes(`href="/tickets/${f.slug}"`), "index links " + f.slug);
  }
  assert.equal(total, SCENARIOS.length);
});

test("the FAQ gives the current number of tickets and links the list", () => {
  const h = read("faq.html");
  assert.ok(h.includes(`<p>${SCENARIOS.length} por ahora, ordenados por niveles de carrera`) && h.includes(`<p>${SCENARIOS.length} so far, ordered by career level`));
  assert.ok(h.includes('<a href="/tickets/">lista de tickets</a>') && h.includes('<a href="/tickets/">tickets list</a>'));
});

test("v0.21: the about, help and FAQ pages and the README tell the career from intern to CIO with the current number of tickets", () => {
  const n = SCENARIOS.length;
  for (const f of ["about.html", "help.html", "faq.html"]) {
    const h = read(f);
    assert.ok(h.includes(`${n} tickets, de becario/a a CIO`) && h.includes(`${n} tickets, from intern to CIO`), f);
  }
  const readme = readFileSync(join(PUB, "..", "README.md"), "utf8");
  assert.ok(readme.includes(`See all ${n} tickets`) && readme.includes(`${n} tickets, from intern to CIO`) && readme.includes("## From intern to CIO"), "README");
  // the README's table by level adds up to the total
  const rows = [...readme.matchAll(/^\|[^|\n]+\|[^|\n]+\| (\d+) \|$/gm)].map((m) => Number(m[1]));
  assert.equal(rows.reduce((a, b) => a + b, 0), n, "README table");
});

test("decision cases (v0.17): their pages say so and give no option, verdict, review or remark away", () => {
  const cases = SCENARIOS.filter((sc) => sc.machine.shell === "case");
  assert.equal(cases.length, 29);
  const index = read("tickets/index.html");
  for (const sc of cases) {
    const h = read(`tickets/${sc.id}.html`);
    const plain = h.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    assert.ok(plain.includes("Caso de decisión · ") && plain.includes("Decision case · "), sc.id + " says it is a decision case");
    assert.ok(plain.includes("Es un caso de decisión: en vez de una consola") && plain.includes("It is a decision case: instead of a system console"), sc.id + " explains the format");
    assert.ok(!plain.includes("Lo resuelves en una consola simulada"), sc.id + " does not promise a console");
    assert.ok(index.includes(`href="/tickets/${sc.id}">${sc.title.es}</a> <span class="tk-tag">Caso de decisión · `), sc.id + " in the list as a decision case");
    // the requester may mention the tempting option in the ticket ("Dell has sent a quote for a bigger host"); the rest of the page may not
    const low = plain.toLowerCase().split(sc.ticket.body.es.toLowerCase()).join("").split(sc.ticket.body.en.toLowerCase()).join("");
    for (const o of sc.case.options) {
      for (const l of ["es", "en"]) {
        for (const x of [o.name[l], o.short[l]].concat(o.review[l], o.detail[l], o.plan[l], o.remark ? [o.remark[l]] : [], o.reviewSay ? [o.reviewSay[l]] : [])) {
          assert.ok(!low.includes(x.trim().toLowerCase()), `${sc.id} shows option ${o.id}: ${x}`);
        }
      }
      assert.ok(!low.includes("decide " + o.id.toLowerCase() + " ") && !low.includes("decide " + o.id.toLowerCase() + "<"), `${sc.id} names a decision`);
    }
    for (const l of ["es", "en"]) for (const d of sc.case.docs) for (const x of d.text[l]) if (x.length > 25) assert.ok(!plain.includes(x), `${sc.id} shows the case file: ${x}`);
  }
});

test("v0.18: the families are a row of buttons on the list and on every family page, and the decision cases have their own", () => {
  const nav = (h) => h.match(/<nav class="tk-fams" aria-label="[^"]+">[\s\S]*?<\/nav>/g) || [];
  const index = read("tickets/index.html");
  assert.equal(nav(index).length, 4, "one row of roles and one of families per language on /tickets/");
  assert.ok(index.indexOf('class="tk-fams"') < index.indexOf('class="tk-list"'), "the buttons come before the lists");
  assert.ok(!nav(index).join("").includes("aria-current"), "no family is current on the list");
  for (const f of FAMILIES) {
    const h = read(`tickets/${f.slug}.html`);
    const rows = nav(h);
    assert.equal(rows.length, 2, f.slug + " has the row in both languages");
    for (const row of rows) {
      assert.equal((row.match(/aria-current="page"/g) || []).length, 1, f.slug + ": exactly one current family");
      assert.ok(row.includes(`<a class="tk-fam" href="/tickets/${f.slug}" aria-current="page">`), f.slug + " is the current one");
      FAMILIES.forEach((g) => assert.ok(row.includes(`href="/tickets/${g.slug}"`), `${f.slug} links ${g.slug}`));
      assert.ok(!/style=/.test(row), "no inline styles (the CSP forbids them)");
    }
  }
  const cases = SCENARIOS.filter((sc) => sc.machine.shell === "case");
  assert.ok(cases.length >= 5);
  for (const sc of cases.filter((x) => x.career === 7)) assert.equal(familyOf(sc.id).slug, "architecture", sc.id);
  assert.deepEqual(SCENARIOS.filter((sc) => familyOf(sc.id).slug === "architecture").map((sc) => sc.id).sort(), cases.filter((sc) => sc.career === 7).map((sc) => sc.id).sort());
  const css = readFileSync(new URL("../public/assets/style.css", import.meta.url), "utf8");
  assert.ok(css.includes(".tk-fam[aria-current=\"page\"]") && css.includes(".tk-fams ul"), "the buttons are styled in style.css");
  assert.ok(read("sitemap.xml").includes("<loc>https://sysadmindesksbyigg.pages.dev/tickets/architecture</loc>"));
  // v0.19: the IT manager's cases (career level 8) have their own family, management
  for (const sc of cases.filter((x) => x.career === 8)) assert.equal(familyOf(sc.id).slug, "management", sc.id);
  assert.deepEqual(SCENARIOS.filter((sc) => familyOf(sc.id).slug === "management").map((sc) => sc.id).sort(), cases.filter((sc) => sc.career === 8).map((sc) => sc.id).sort());
  const mg = read("tickets/management.html");
  assert.ok(mg.includes("<h1>Casos de gestión de IT y servicio</h1>") && mg.includes("IT and service management"));
  assert.ok(mg.includes('<span class="tk-tag">Responsable de IT · Caso de decisión · ') && mg.includes('<span class="tk-tag">IT manager · Decision case · '));
  assert.ok(read("sitemap.xml").includes("<loc>https://sysadmindesksbyigg.pages.dev/tickets/management</loc>"));
  // v0.20: the IT director's cases (career level 9) have their own family, leadership, ready for the CIO's (level 10)
  for (const sc of cases.filter((x) => x.career >= 9)) assert.equal(familyOf(sc.id).slug, "leadership", sc.id);
  assert.deepEqual(SCENARIOS.filter((sc) => familyOf(sc.id).slug === "leadership").map((sc) => sc.id).sort(), cases.filter((sc) => sc.career >= 9).map((sc) => sc.id).sort());
  const ld = read("tickets/leadership.html");
  assert.ok(ld.includes("<h1>Casos de dirección de IT y CIO</h1>") && ld.includes("IT leadership and CIO"));
  assert.ok(ld.includes('<span class="tk-tag">Dirección de IT · Caso de decisión · ') && ld.includes('<span class="tk-tag">IT director · Decision case · '));
  assert.ok(read("sitemap.xml").includes("<loc>https://sysadmindesksbyigg.pages.dev/tickets/leadership</loc>"));
  // v0.21: the CIO's cases (career level 10) close the family: eleven cases, the CIO's tagged as such
  assert.equal(cases.filter((sc) => sc.career >= 9).length, 11);
  assert.ok(ld.includes('<span class="tk-tag">CIO · Caso de decisión · ') && ld.includes('<span class="tk-tag">CIO · Decision case · '));
  for (const id of ["erp-renew-or-saas", "copilot-group-wide", "divestiture-tenant-split", "three-year-board-plan", "ransomware-board"])
    assert.ok(read("sitemap.xml").includes(`<loc>https://sysadmindesksbyigg.pages.dev/tickets/${id}</loc>`), id + " in the sitemap");
});

test("/equipos: the service for teams, in both languages, reachable from the menus, contact only by the form or LinkedIn", () => {
  const h = read("equipos.html");
  assert.ok(h.includes("<h1>SysAdmin Desks para equipos de IT</h1>") && h.includes('<h2 class="h1-en">SysAdmin Desks for IT teams</h2>'));
  assert.ok(h.includes('href="https://inigogonzalezgarcia.github.io/about.html?tema=sysadmindesks-equipos#contacto"'), "the contact form, with the topic");
  assert.ok(h.includes('href="https://www.linkedin.com/in/igonzalez93"'));
  assert.ok(!/mailto:|@[a-z0-9-]+\.[a-z]/i.test(h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/https?:\/\/[^"\s]+/g, "")), "no email address");
  assert.ok(!/\d\s?€|€\s?\d/.test(h), "no prices");
  assert.ok(h.includes(`${SCENARIOS.length} tickets`), "the catalogue count follows the desks");
  for (const f of ["tickets/index.html", "tickets/ad-lockout.html"]) assert.ok(read(f).includes('<a class="nav-plain" href="/equipos">'), f + " menu links /equipos");
  assert.ok(read("assets/app.js").includes('href: "/equipos"'), "the simulator menu links /equipos");
});

test("v0.23: the home page links every family page by technology and /equipos", () => {
  const h = read("index.html");
  for (const f of FAMILIES) assert.ok(h.includes(`<a class="tk-fam" href="/tickets/${f.slug}">`), "home links " + f.slug);
  assert.ok(h.includes("<h3>Por tecnología</h3>") && h.includes("<h3>By technology</h3>"));
  assert.ok(h.includes('<li><a href="/equipos">Para equipos de IT</a>') && h.includes('<li><a href="/equipos">For IT teams</a>'));
});

test("v0.25: the documentation pages have the same top menu as the ticket pages, and the VPN ticket is in networking", () => {
  for (const [f, path] of [["help.html", "/help"], ["about.html", "/about"], ["faq.html", "/faq"], ["terms.html", "/terms"], ["privacy.html", "/privacy"]]) {
    const h = read(f);
    assert.ok(h.includes('<div id="nav-menu" class="nav-menu">') && h.includes('<a class="nav-plain" href="/equipos">'), f + " has the menu");
    assert.ok(h.includes(`href="${path}" aria-current="page"`), f + " marks itself");
    assert.ok(h.includes('<script src="assets/doc.js" defer></script>'), f + " loads doc.js for the menu");
  }
  assert.equal(familyOf("vpn-anyconnect").slug, "networking");
});

test("English ticket pages (pilot): lang en, English title and description, own canonical, hreflang both ways, one language per URL", () => {
  for (const id of EN_TICKETS) {
    const sc = SCENARIOS.find((s) => s.id === id), m = ticketMeta(sc);
    const h = read(`en/tickets/${id}.html`), es = read(`tickets/${id}.html`);
    assert.ok(h.startsWith("<!doctype html>\n<html lang=\"en\""), id + " lang en");
    assert.equal(attr(h, /<title>([^<]+)<\/title>/), m.titleEn.replace(/&/g, "&amp;"), id + " English title");
    assert.equal(attr(h, /<meta name="description" content="([^"]+)">/), TICKET_SEO[id].en.desc.replace(/&/g, "&amp;").replace(/"/g, "&quot;"), id + " English description");
    assert.ok(TICKET_SEO[id].en.desc.length <= 160, id + " English description length");
    assert.equal(attr(h, /<link rel="canonical" href="([^"]+)">/), `${SITE}/en/tickets/${id}`, id + " canonical");
    assert.ok(h.includes('<meta property="og:locale" content="en_GB">'), id + " og:locale");
    for (const page of [h, es]) {
      assert.ok(page.includes(`<link rel="alternate" hreflang="es" href="${SITE}/tickets/${id}">`), id + " hreflang es");
      assert.ok(page.includes(`<link rel="alternate" hreflang="en" href="${SITE}/en/tickets/${id}">`), id + " hreflang en");
      assert.ok(page.includes(`<link rel="alternate" hreflang="x-default" href="${SITE}/tickets/${id}">`), id + " x-default");
    }
    assert.ok(!h.includes('<article class="es"') && (h.match(/<h1>/g) || []).length === 1, id + " only the English article, one H1");
    assert.ok(!es.includes('<article class="en"') && (es.match(/<h1>/g) || []).length === 1, id + " only the Spanish article on the Spanish page");
    assert.ok(es.includes(`<a href="/en/tickets/${id}" hreflang="en" lang="en">Read this ticket in English</a>`), id + " Spanish page links to English");
    assert.ok(h.includes(`<a href="/tickets/${id}" hreflang="es" lang="es">Leer este ticket en español</a>`), id + " English page links back");
    assert.ok(h.includes(` data-only="en" data-alt="/tickets/${id}"`) && es.includes(` data-only="es" data-alt="/en/tickets/${id}"`), id + " the switch goes to the other URL");
    assert.ok(jsonLd(h).some((j) => j["@type"] === "BreadcrumbList" && j.itemListElement[3].item === `${SITE}/en/tickets/${id}`), id + " English breadcrumbs");
  }
  const others = SCENARIOS.filter((s) => !EN_TICKETS.includes(s.id));
  assert.ok(others.every((s) => !read(`tickets/${s.id}.html`).includes('hreflang="en"')), "no hreflang on tickets without an English page");
});

test("one H1 on every page: the English heading of a bilingual page is an H2 styled as the H1", () => {
  for (const [f] of PAGES) {
    const h = read(f);
    assert.equal((h.match(/<h1[ >]/g) || []).length, 1, f + " has one H1");
  }
  for (const id of EN_TICKETS) assert.equal((read(`en/tickets/${id}.html`).match(/<h1[ >]/g) || []).length, 1, id + " English page has one H1");
  const idx = read("tickets/index.html");
  assert.ok(idx.includes('<h2 id="english">Practice tickets in English</h2>') && !idx.includes("In English:"), "/tickets/ has the English section");
});

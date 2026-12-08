// Refreshes data/connectors.json from Claude's public marketplace.
// Reads every /marketplace/connectors/<slug> page listed in claude.com's sitemap,
// three at a time with a short pause, and keeps what each listing states.
// Usage: node scripts/fetch.mjs   (Node 18+, no dependencies)
import { writeFile } from "node:fs/promises";

const UA = "claude-connectors-list (+https://github.com/UsmanHaider15/claude-connectors-list)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": UA } });
    if (res.ok) return res.text();
    if (res.status === 404) return null;
    await sleep(2000 * (attempt + 1));
  }
  return null;
}

function lines(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .split("\n").map((s) => s.trim()).filter(Boolean);
}

function parse(slug, html) {
  const L = lines(html);
  const start = L.indexOf("Search", L.indexOf("Service partners"));
  if (start < 0) return null;
  let k = start + 1;
  const name = L[k++];
  let verified = false;
  if (L[k] === "Anthropic verified") { verified = true; k++; }
  const description = L[k];
  const at = (label) => { const i = L.indexOf(label, k); return i < 0 ? null : i; };
  const categories = [];
  const c = at("Categories");
  if (c !== null) {
    for (let i = c + 1; i < L.length && !["Made by", "Sign-in", "Added", "Works with"].includes(L[i]); i++) {
      if (L[i] !== ",") categories.push(L[i].replace(/^,\s*|,\s*$/g, ""));
    }
  }
  const val = (label) => { const i = at(label); return i === null ? "" : L[i + 1]; };
  return { slug, name, description, maker: val("Made by"), categories, added: val("Added"), signIn: val("Sign-in"), verified };
}

const sitemap = await get("https://claude.com/sitemap.xml");
const urls = [...new Set(sitemap.match(/https:\/\/claude\.com\/marketplace\/connectors\/[a-z0-9-]+/g))];
console.log(`${urls.length} connector pages in the sitemap`);

const out = [];
let next = 0;
async function worker() {
  while (next < urls.length) {
    const url = urls[next++];
    const slug = url.split("/").pop();
    const html = await get(url);
    const row = html && parse(slug, html);
    if (row) out.push(row);
    await sleep(300);
  }
}
await Promise.all([worker(), worker(), worker()]);

out.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
const fetched = new Date().toISOString().slice(0, 10);
await writeFile(
  new URL("../data/connectors.json", import.meta.url),
  JSON.stringify({ source: "https://claude.com/sitemap.xml (marketplace/connectors pages)", fetched, connectors: out }, null, 1) + "\n"
);
console.log(`wrote ${out.length} connectors (${fetched}); now run: node scripts/build.mjs`);

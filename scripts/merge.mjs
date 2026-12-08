// Turns collected/directory.tsv (from scripts/collect-directory.js) into data/directory.json,
// joined to data/connectors.json (the public marketplace pages, from scripts/fetch.mjs) by name.
// A card's lines are: name, badges (Community, New, Beta, Trending), description, type, then
// "By <maker>" for connectors or "<owner>/<repo>" for plugins.
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const BADGES = new Set(["Community", "New", "Beta", "Trending"]);
const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const tsv = await readFile(new URL("collected/directory.tsv", root), "utf8");
const { connectors } = JSON.parse(await readFile(new URL("data/connectors.json", root), "utf8"));
const byName = new Map();
for (const c of connectors) {
  const k = norm(c.name);
  if (!byName.has(k)) byName.set(k, []);
  byName.get(k).push(c);
}
const used = new Set();
const entries = [];
for (const row of tsv.split("\n").filter(Boolean)) {
  const [id, rank, name = "", ...rest0] = row.split("\t");
  const badges = rest0.filter((s) => BADGES.has(s));
  const rest = rest0.filter((s) => !BADGES.has(s));
  let maker = null, repo = null;
  if (rest.length && rest.at(-1).startsWith("By ")) maker = rest.pop().slice(3);
  else if (rest.length && /^[\w.-]+\/[\w.-]+$/.test(rest.at(-1))) repo = rest.pop();
  const type = rest.length >= 2 ? rest.pop() : "";
  const description = rest[0] && rest[0] !== "(No description)" ? rest[0] : "";
  const e = { id, rank: Number(rank), name, description, type, maker, repo, community: badges.includes("Community"), badges: badges.filter((b) => b !== "Community") };
  let cands = (byName.get(norm(name)) || []).filter((c) => !used.has(c.slug));
  if (cands.length > 1) {
    const same = cands.filter((c) => norm(c.maker) === norm(maker));
    if (same.length) cands = same;
  }
  if (cands.length) {
    const c = cands[0];
    used.add(c.slug);
    Object.assign(e, { slug: c.slug, categories: c.categories, added: c.added || null, signIn: c.signIn || null });
  }
  entries.push(e);
}
const fetched = new Date().toISOString().slice(0, 10);
await writeFile(new URL("data/directory.json", root), JSON.stringify({
  source: "https://claude.ai/directory/all (every card, scrolled to the end, signed in), joined to claude.com/marketplace/connectors pages by name",
  fetched,
  note: "rank = position in the directory's default order (0 = first)",
  entries,
}, null, 0) + "\n");
console.log(`wrote ${entries.length} entries, ${used.size} joined to marketplace pages (${fetched})`);

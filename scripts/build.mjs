// Builds README.md and the browse pages from data/directory.json, data/connectors.json and data/picks.json.
// Usage: node scripts/build.mjs   (Node 18+, no dependencies)
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = async (p) => JSON.parse(await readFile(new URL(p, root), "utf8"));
const { fetched, entries } = await read("data/directory.json");
const { connectors: marketplace } = await read("data/connectors.json");
const picks = await read("data/picks.json");

const UTM = "utm_source=github&utm_medium=list&utm_campaign=claude-connectors-list";
const BLOG = (path) => `https://sitelas.com/blog/${path}?${UTM}`;
const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
const esc = (s) => clean(s).replace(/([\[\]*<>`|_])/g, "\\$1");
const num = (n) => n.toLocaleString("en-US");
const fmtDate = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const catSlug = (c) => c.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const PAGE = 1000;

// Every marketplace page, including the few the directory cards no longer show.
const joined = new Set(entries.filter((e) => e.slug).map((e) => e.slug));
const all = [
  ...entries,
  ...marketplace.filter((m) => !joined.has(m.slug)).map((m) => ({
    id: null, rank: Infinity, name: m.name, description: m.description, type: "Connector", maker: m.maker,
    repo: null, community: false, badges: [], slug: m.slug, categories: m.categories, added: m.added || null, signIn: m.signIn || null,
  })),
];
const byRank = (a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "en", { sensitivity: "base" });
const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.rank - b.rank;

const isConnector = (e) => /connector/i.test(e.type);
const isDesktop = (e) => e.type === "Desktop extension";
const isPlugin = (e) => !isConnector(e) && !isDesktop(e);

const link = (e) =>
  e.slug ? `https://claude.com/marketplace/connectors/${e.slug}` : `https://claude.ai/plugins/id/${e.id}`;

const line = (e, { added = false } = {}) => {
  const bits = [];
  if (e.maker) bits.push(`by ${esc(e.maker)}`);
  if (e.repo) bits.push(`from [${esc(e.repo)}](https://github.com/${e.repo})`);
  if (!isConnector(e)) bits.push(esc(e.type));
  if (e.community) bits.push("Community");
  for (const b of e.badges) bits.push(b);
  if (added && e.added) bits.push(`added ${e.added}`);
  return `- **[${esc(e.name)}](${link(e)})** — ${esc(e.description) || "_no description_"}${bits.length ? ` · ${bits.join(" · ")}` : ""}`;
};

async function pagedFiles(dir, title, intro, list) {
  await rm(new URL(`${dir}/`, root), { recursive: true, force: true });
  await mkdir(new URL(`${dir}/`, root), { recursive: true });
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const file = (n) => `${n}.md`;
  for (let n = 1; n <= pages; n++) {
    const chunk = list.slice((n - 1) * PAGE, n * PAGE);
    const nav = pages > 1 ? "Pages: " + Array.from({ length: pages }, (_, i) => (i + 1 === n ? `**${i + 1}**` : `[${i + 1}](${file(i + 1)})`)).join(" · ") : "";
    const from = (n - 1) * PAGE + 1;
    await writeFile(new URL(`${dir}/${file(n)}`, root), [
      `# ${title}${pages > 1 ? ` (${num(from)}–${num(from + chunk.length - 1)})` : ""}`,
      "",
      intro,
      "",
      `[← README](../README.md)${nav ? " · " + nav : ""}`,
      "",
      ...chunk.map((e) => line(e)),
      "",
      ...(nav ? [nav, ""] : []),
    ].join("\n"));
  }
  return `${dir}/1.md`;
}

const snap = `Snapshot: ${fmtDate(fetched)}.`;

// 1. The whole directory, in its own order.
const directoryOrder = [...all].sort(byRank);
const dirFile = await pagedFiles("directory", "Claude's connector directory, in its own order",
  `All ${num(all.length)} entries, in the order Claude's directory lists them by default (its "Top connectors" order). ${snap}`, directoryOrder);

// 2. Categories (from the public marketplace pages; the directory cards carry none).
const cats = new Map();
for (const e of all) if (e.slug) for (const c of e.categories?.length ? e.categories : ["Not categorized"]) {
  if (!cats.has(c)) cats.set(c, []);
  cats.get(c).push(e);
}
const catList = [...cats.entries()].map(([c, l]) => [c, l.sort(byRank)]).sort((a, b) => b[1].length - a[1].length);
await rm(new URL("categories/", root), { recursive: true, force: true });
await mkdir(new URL("categories/", root), { recursive: true });
for (const [cat, list] of catList) {
  await writeFile(new URL(`categories/${catSlug(cat)}.md`, root), [
    `# ${cat} connectors for Claude`,
    "",
    `${num(list.length)} connectors whose page on Claude's public marketplace lists **${cat}**${cat === "Not categorized" ? " (they name no category)" : ""}, in the directory's own order. ${snap}`,
    "",
    "[← All categories](../README.md#browse-by-category)",
    "",
    ...list.map((e) => line(e, { added: true })),
    "",
  ].join("\n"));
}

// 3. A–Z.
const letterOf = (n) => { const c = n.trim().charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : /[0-9]/.test(c) ? "0-9" : "other"; };
const letters = new Map();
for (const e of [...all].sort(byName)) {
  const L = letterOf(e.name);
  if (!letters.has(L)) letters.set(L, []);
  letters.get(L).push(e);
}
const letterKeys = [...letters.keys()].sort((a, b) => (a === "other") - (b === "other") || (a === "0-9" ? -1 : b === "0-9" ? 1 : a.localeCompare(b)));
await rm(new URL("a-z/", root), { recursive: true, force: true });
await mkdir(new URL("a-z/", root), { recursive: true });
// Big letters split into parts so each file stays well under GitHub's rendering limit.
const AZ_PART = 1200;
const azFiles = [];
for (const L of letterKeys) {
  const list = letters.get(L);
  const parts = Math.ceil(list.length / AZ_PART);
  for (let n = 1; n <= parts; n++) azFiles.push({ L, n, parts, file: `${L.toLowerCase()}${parts > 1 ? `-${n}` : ""}.md`, list: list.slice((n - 1) * AZ_PART, n * AZ_PART) });
}
const azLabel = (f) => `${f.L === "other" ? "Other" : f.L}${f.parts > 1 ? ` (${f.n})` : ""}`;
const azLinks = (prefix) => azFiles.map((f) => `[${azLabel(f)}](${prefix}${f.file})`).join(" · ");
for (const f of azFiles) {
  await writeFile(new URL(`a-z/${f.file}`, root), [
    `# Claude connectors: ${f.L === "other" ? "names in other scripts" : f.L}${f.parts > 1 ? `, part ${f.n} of ${f.parts}` : ""}`,
    "",
    `${num(f.list.length)} entries, A to Z. ${snap}`,
    "",
    `[← README](../README.md) · ${azLinks("")}`,
    "",
    ...f.list.map((e) => line(e)),
    "",
  ].join("\n"));
}

// 4. Smaller views.
const newest = all.filter((e) => e.badges.includes("New")).sort(byRank);
const newFile = await pagedFiles("new", "New in Claude's connector directory",
  `${num(newest.length)} entries carrying the directory's **New** badge, in the directory's own order. ${snap}`, newest);
const desktop = all.filter(isDesktop).sort(byRank);
const desktopFile = await pagedFiles("desktop-extensions", "Desktop extensions for Claude",
  `${num(desktop.length)} desktop extensions: connectors that run on your own computer through the Claude desktop app, in the directory's own order. ${snap}`, desktop);
const plugins = all.filter(isPlugin).sort(byRank);
const pluginsFile = await pagedFiles("plugins", "Claude plugins and skills in the directory",
  `${num(plugins.length)} directory entries that are plugins (skills, commands, agents, hooks, local MCP servers) rather than a single connector, in the directory's own order. ${snap}`, plugins);

// README.
const pickCount = picks.groups.reduce((n, g) => n + g.items.length, 0);
const bySlug = new Map(all.filter((e) => e.slug).map((e) => [e.slug, e]));
const startHere = picks.groups.flatMap((g) => [
  `### ${g.title}`,
  "",
  ...g.items.map((it) => {
    if (it.slug) {
      const e = bySlug.get(it.slug);
      if (!e) throw new Error(`pick ${it.slug} is no longer on the marketplace: remove or replace it in data/picks.json`);
      return `- **[${esc(e.name)}](${link(e)})** · by ${esc(e.maker)} — ${it.note}`;
    }
    return `- **[${it.name}](${it.url})** · by ${it.maker} — ${it.note} [More](${it.more})`;
  }),
  "",
]);
const top = directoryOrder.filter(isConnector).slice(0, 100);
const withPage = all.filter((e) => e.slug).length;

const readme = [
  "# Claude Connectors List",
  "",
  `Every entry in Claude's connector directory, **${num(all.length)}** of them: in the directory's own order, by category and A to Z, plus ${pickCount} hand-picked to start with. Snapshot: **${fmtDate(fetched)}**.`,
  "",
  `A connector lets Claude read from and act in another app (Gmail, Notion, Slack, your website) with your permission. New to them? [What are Claude connectors?](${BLOG("what-are-claude-connectors")}) explains them in plain words.`,
  "",
  "| In the directory | |",
  "| --- | ---: |",
  `| All entries | ${num(all.length)} |`,
  `| Connectors | ${num(all.filter(isConnector).length)} |`,
  `| With the Community badge | ${num(all.filter((e) => e.community).length)} |`,
  `| With a public page on claude.com (by category below) | ${num(withPage)} |`,
  `| Desktop extensions | ${num(desktop.length)} |`,
  `| Plugins and skills | ${num(plugins.length)} |`,
  `| Marked New | ${num(newest.length)} |`,
  "",
  "## Contents",
  "",
  `- [Start here: ${pickCount} picks by job](#start-here)`,
  "- [The directory's top 100](#the-directorys-top-100)",
  "- [Browse by category](#browse-by-category)",
  "- [Browse everything](#browse-everything)",
  "- [How to add a connector](#how-to-add-a-connector)",
  "- [Stay in control](#stay-in-control)",
  "- [About this list](#about-this-list)",
  "",
  "## Start here",
  "",
  `${pickCount} connectors grouped by the job they do, with a plain note on who each suits. Checked on its listing ${fmtDate(picks.checked)}. The longer write-up with screenshots: [the best Claude connectors](${BLOG("best-claude-connectors")}).`,
  "",
  ...startHere,
  "## The directory's top 100",
  "",
  `The first 100 connectors in the order Claude's directory shows under \"Top connectors\". The full order is in [directory/](${dirFile}).`,
  "",
  "| # | Connector | What it does | By |",
  "| ---: | --- | --- | --- |",
  ...top.map((e, i) => `| ${i + 1} | [${esc(e.name)}](${link(e)})${e.community ? " · Community" : ""} | ${esc(e.description)} | ${esc(e.maker || e.repo || "")} |`),
  "",
  "## Browse by category",
  "",
  `Categories come from each connector's page on [Claude's public marketplace](https://claude.com/marketplace/connectors), so they cover the ${num(withPage)} connectors that have one. Each file keeps the directory's own order; a connector can be in more than one.`,
  "",
  "| Category | Connectors |",
  "| --- | ---: |",
  ...catList.map(([c, l]) => `| [${c}](categories/${catSlug(c)}.md) | ${num(l.length)} |`),
  "",
  "## Browse everything",
  "",
  `- **[The whole directory, in its own order](${dirFile})**: all ${num(all.length)} entries, ${num(PAGE)} a page.`,
  `- **A to Z:** ${azLinks("a-z/")}`,
  `- **[New](${newFile})**: ${num(newest.length)} entries with the directory's New badge.`,
  `- **[Desktop extensions](${desktopFile})**: ${num(desktop.length)} connectors that run on your computer through the Claude desktop app.`,
  `- **[Plugins and skills](${pluginsFile})**: ${num(plugins.length)} bundles of skills, commands, agents and local servers, mostly for Claude Code.`,
  "",
  "**Community** marks entries that carry the directory's Community badge: built by third parties and published in Claude's directory. Read the listing and check the maker before you connect one.",
  "",
  "## How to add a connector",
  "",
  "1. In a Claude chat, click **+**, hover over **Connectors** and choose **Manage connectors**. Or go to **Customize → Connectors**.",
  "2. Find the connector and open its page.",
  "3. Click **Connect** and sign in to that app.",
  "4. In a chat, check that the connector is switched on.",
  "",
  `On Team and Enterprise plans, an owner turns a connector on for the organization first. In Claude Code, connectors added on claude.ai carry over when you sign in with the same account. Developers adding servers by hand: [Claude MCP servers worth adding](${BLOG("claude-mcp-servers")}).`,
  "",
  "## Stay in control",
  "",
  "- **Read before it acts.** Claude can ask before each tool it uses. Choose *Allow once* until you trust a connector.",
  "- **Check who made it.** Every listing names its maker. Only connect apps from developers you trust.",
  "- **Grant only what you need**, and remove connectors you stop using.",
  "",
  "## About this list",
  "",
  `- **Source:** every card on [claude.ai/directory/all](https://claude.ai/directory/all), scrolled to the end while signed in on ${fmtDate(fetched)}, joined by name to the public pages under \`claude.com/marketplace/connectors/\` for categories and the month each was added. Names, descriptions and makers are the listings' own words.`,
  "- **Links** go to the public claude.com page where there is one. Otherwise they open the listing inside Claude (you may need to sign in).",
  "- **Order:** lists keep the directory's default \"Top connectors\" order. Anthropic doesn't say how it ranks them.",
  "- **Refresh:** run [scripts/collect-directory.js](scripts/collect-directory.js) in your browser's console on claude.ai/directory/all, save the result as `collected/directory.tsv`, then `node scripts/fetch.mjs && node scripts/merge.mjs && node scripts/build.mjs` (Node 18+, no dependencies).",
  "- **Spotted something wrong or missing?** Open an issue or a pull request. Edit `data/picks.json` for the hand-picked section; everything else is generated.",
  "- Using ChatGPT too? The same idea for its plugin directory: [chatgpt-plugins-list](https://github.com/UsmanHaider15/chatgpt-plugins-list).",
  "- Giving an agent its own inbox, phone number, browser or wallet? [tools-for-ai-agents](https://github.com/UsmanHaider15/tools-for-ai-agents) picks the connectors and plugins built for that.",
  "",
  "Not affiliated with Anthropic. Claude is a trademark of Anthropic, PBC. List content: [CC0 1.0](LICENSE).",
  "",
].join("\n");

await writeFile(new URL("README.md", root), readme);
console.log(`README.md: ${all.length} entries, ${catList.length} categories, ${newest.length} new, ${desktop.length} desktop, ${plugins.length} plugins`);

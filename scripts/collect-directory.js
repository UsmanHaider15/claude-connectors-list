// Collects every card in Claude's connector directory.
// 1. Sign in to claude.ai and open https://claude.ai/directory/all
// 2. Paste this into the browser's DevTools console. It scrolls until no new cards load
//    (about 15 minutes for ~17,000 cards), then copies one line per card to the clipboard.
// 3. Save the clipboard as collected/directory.tsv, then run:
//    node scripts/fetch.mjs && node scripts/merge.mjs && node scripts/build.mjs
// It only reads the page; it connects nothing.
(async () => {
  const main = document.querySelector("main");
  const sel = 'a[href^="/plugins/id/"]';
  let prev = -1, same = 0;
  while (same < 8) {
    const n = main.querySelectorAll(sel).length;
    same = n === prev ? same + 1 : 0;
    prev = n;
    document.querySelectorAll("*").forEach((e) => { if (e.scrollHeight > e.clientHeight + 50) e.scrollTop = e.scrollHeight; });
    await new Promise((r) => setTimeout(r, 1000));
  }
  const ids = (el) => new Set([...el.querySelectorAll(sel)].map((a) => a.getAttribute("href").split("?")[0])).size;
  // Icon-font glyphs (private-use characters) and invisible spaces are dropped.
  const clean = (s) => s.replace(/[-​-‍﻿ \t]/g, " ").replace(/\s+/g, " ").trim();
  const seen = new Set(), out = [];
  let rank = 0;
  for (const a of main.querySelectorAll(sel)) {
    const id = a.getAttribute("href").split("?")[0].replace("/plugins/id/", "");
    if (seen.has(id)) continue;
    seen.add(id);
    let card = a, lines = [];
    for (let i = 0; i < 8; i++) {
      card = card.parentElement;
      if (!card || ids(card) > 1) break;
      lines = card.innerText.split("\n").map(clean).filter(Boolean);
    }
    out.push([id, rank++, ...lines].join("\t"));
  }
  copy(out.join("\n")); // DevTools helper
  console.log(`${out.length} cards copied`);
})();

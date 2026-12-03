import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { chapters } from "../app/textbook.js";
import { dictionary } from "../app/glossary.js";
test("章は基礎→応用、全章に目標・用語・本文・図・例・復習", () => {
  assert.equal(chapters.length, 19);
  assert.equal(new Set(chapters.map((c) => c.id)).size, 19);
  let order = 0;
  for (const c of chapters) {
    const next = ["基礎", "応用"].indexOf(c.part);
    assert.ok(next >= order);
    order = next;
    for (const field of ["goal", "terms", "body", "example", "q", "a"])
      assert.ok(c[field].length > 0, c.id + field);
    assert.ok(c.flow.length >= 3);
  }
});
test("教科書に機種特化（SAO2）の内容が残っていない", () => {
  for (const c of chapters) {
    for (const field of ["title", "goal", "terms", "body", "example", "q", "a"])
      assert.doesNotMatch(c[field], /SAO/i, c.id + field);
  }
  for (const [term, body] of dictionary) {
    assert.doesNotMatch(term + body, /SAO/i, term);
  }
  assert.ok(!dictionary.some(([term]) => term === "スナイパーチャンス"));
  assert.ok(!dictionary.some(([term]) => term === "ラストアタック"));
  for (const page of ["index.html", "advanced.html"]) {
    const html = readFileSync(new URL("../" + page, import.meta.url), "utf8");
    assert.doesNotMatch(html, /SAO/i, page);
    assert.doesNotMatch(html, /#sim|#machine|#reels/, page);
  }
});
test("入口が参照するローカル資産が存在・未存在PDFはリンクしない", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const [, href] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    if (/^https?:/.test(href)) continue;
    assert.ok(existsSync(new URL("../" + href, import.meta.url)), href);
  }
  assert.doesNotMatch(html, /href="[^"]+\.pdf/);
});

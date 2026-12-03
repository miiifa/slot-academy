import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { chapters } from "../app/textbook.js";
import { dictionary } from "../app/glossary.js";
import { sources } from "../app/sources.js";
import {
  validateProfile,
  itemsOf,
  estimate,
} from "../archive/analysis/analysis-data.js";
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
test("ページ内の #learn/ 章リンクがすべて実在する章を指す", () => {
  const ids = new Set(chapters.map((c) => c.id));
  for (const page of ["index.html", "advanced.html"]) {
    const html = readFileSync(new URL("../" + page, import.meta.url), "utf8");
    for (const [, slug] of html.matchAll(/#learn\/([a-z0-9-]+)/g)) {
      assert.ok(ids.has(slug), page + " -> " + slug);
    }
  }
  // クイズの関連章リンクは各章自身のIDから生成される（main.js）ため、
  // 全問ぶんのスラッグが実在することもここで担保する。
  for (const c of chapters) assert.ok(ids.has(c.id), c.id);
});
test("出典は14件そろい、名称とURLを持つ", () => {
  assert.equal(sources.length, 14);
  for (const s of sources) {
    assert.ok(s.name.length > 0, s.id);
    assert.match(s.url, /^https:\/\//, s.id);
  }
});
test("保管中の分析コード（archive/analysis）は検証を通り、推測計算が動く", () => {
  const sample = JSON.parse(
    readFileSync(
      new URL("../archive/analysis/sample-profile.json", import.meta.url),
      "utf8",
    ),
  );
  const profile = validateProfile(sample);
  const items = itemsOf(profile);
  assert.ok(items.length > 0);
  const result = estimate(items, 10000, { cz: 60, bonus: 45 });
  assert.equal(result.posterior.length, 6);
});
test("共通ヘッダーのラベルが全ページで一致し、本文中の戻るボタンを置かない", () => {
  const labels = [
    "① 全体像",
    "② 基礎6単元",
    "③ 教科書19章",
    "④ 用語辞典",
    "⑤ 理解度確認",
    "資料",
  ];
  for (const page of ["index.html", "advanced.html"]) {
    const html = readFileSync(new URL("../" + page, import.meta.url), "utf8");
    assert.ok(html.includes('class="site-header"'), page);
    let at = -1;
    for (const label of labels) {
      const i = html.indexOf(label);
      assert.ok(i > at, page + " のヘッダーラベル: " + label);
      at = i;
    }
    // 遷移はヘッダーに一本化し、本文中の戻るボタンと分析へのリンクは置かない。
    assert.doesNotMatch(html, /入口に戻る|back-link/, page);
    assert.doesNotMatch(html, /analysis\.html/, page);
  }
  // 章移動は目次に一本化し、章末の前後章ボタンは生成しない。
  const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(main, /前の章|次の章|chapter-controls/);
});
test("入口が参照するローカル資産が存在・未存在PDFはリンクしない", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const [, href] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    if (/^https?:/.test(href)) continue;
    assert.ok(existsSync(new URL("../" + href, import.meta.url)), href);
  }
  assert.doesNotMatch(html, /href="[^"]+\.pdf/);
});

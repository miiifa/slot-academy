const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox"],
  });
  const root = process.env.BASE_URL || "http://127.0.0.1:8000";
  fs.mkdirSync("test-results", { recursive: true });
  try {
    for (const width of [360, 390, 768, 1366]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        isMobile: width < 500,
        hasTouch: width < 500,
      });
      const errors = [];
      page.on("dialog", d=>d.accept());
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("response", (r) => {
        if (r.status() >= 400) errors.push(r.status() + " " + r.url());
      });
      const noOverflow = async (label) =>
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          label + " overflow " + width,
        );
      // 入口：全体像→基礎教科書の導線
      await page.goto(root.replace(/\/$/, "")+"/index.html");
      await page.locator('[data-to="journey"]').first().click();
      for (let i = 0; i < 4; i++) await page.click("#next");
      assert.match(await page.locator("#stage-title").textContent(), /引き戻し/);
      await noOverflow("journey");
      await page.locator('[data-to="book"]').last().click();
      await page.waitForSelector("#book.active");
      assert.match(await page.locator("#book h1").textContent(), /基礎教科書/);
      await noOverflow("book");
      // advanced：全ビューの切替と横はみ出し
      await page.goto(root.replace(/\/$/, "")+"/advanced.html");
      await page.waitForSelector("#chapterContent h2");
      for (const view of ["learn", "words", "quiz", "resources"]) {
        await page.locator(`[data-view="${view}"]`).click();
        await page.waitForSelector(`#view-${view}.active`);
        await noOverflow(view);
      }
      // 教科書：目次プルダウンで章移動・復習の開閉
      await page.locator('[data-view="learn"]').click();
      await page.selectOption("#chapterSelect", "b-return");
      await page.waitForFunction(() =>
        document
          .querySelector("#chapterContent h2")
          .textContent.includes("8."),
      );
      assert.match(
        await page.locator("#chapterContent").textContent(),
        /引き戻しはAT等の終了後/,
      );
      await page.locator("#chapterContent summary").click();
      assert.ok(
        (await page.locator("#chapterContent details").getAttribute("open")) !==
          null,
      );
      // 章の下部に目次・入口への戻り導線がある
      assert.ok(
        (await page.locator('#chapterContent a[href="#learn"]').count()) >= 1,
      );
      assert.ok(
        (await page.locator('#chapterContent a[href="index.html"]').count()) >=
          1,
      );
      // 目次リンクからも章へ移動できる
      await page.locator("#chapterNav a").first().click();
      await page.waitForFunction(() =>
        document
          .querySelector("#chapterContent h2")
          .textContent.includes("1."),
      );
      // 章指定なしの #learn では目次への案内が主役になる
      await page.locator('[data-view="learn"]').click();
      await page.waitForFunction(() =>
        document
          .querySelector("#chapterContent")
          .textContent.includes("目次から章を選んでください"),
      );
      // 辞典：検索ヒット件数の表示と0件時の案内リンク
      await page.locator('[data-view="words"]').click();
      await page.fill("#termSearch", "純増");
      assert.ok((await page.locator("#glossary .term").count()) > 0);
      assert.match(await page.locator("#glossaryCount").textContent(), /件/);
      await page.fill("#termSearch", "zzzz");
      assert.match(await page.locator("#glossary").textContent(), /ありません/);
      assert.equal(
        await page.locator('#glossary a[href="#learn"]').count(),
        1,
      );
      // 理解度確認：関連章リンクは回答後のみ、正解数は回答直後に更新され、
      // 進捗は再読込しても復元される
      await page.locator('[data-view="quiz"]').click();
      assert.ok(await page.locator("#quizChapter").isHidden());
      await page.locator("#choices button").first().click();
      assert.match(await page.locator("#feedback").textContent(), /正解/);
      assert.match(await page.locator("#quizCounter").textContent(), /正解 1/);
      assert.ok(await page.locator("#quizChapter").isVisible());
      await page.click("#quizNext");
      assert.match(await page.locator("#quizCounter").textContent(), /^2 /);
      await page.reload();
      await page.locator('[data-view="quiz"]').click();
      assert.match(await page.locator("#quizCounter").textContent(), /^2 /);
      await page.click("#quizRestart");
      assert.match(await page.locator("#quizCounter").textContent(), /^1 /);
      // 資料：印刷ボタンと出典一覧がある（旧デモ・機種別へのリンクはない）
      await page.locator('[data-view="resources"]').click();
      assert.ok(await page.locator("#printBook").count());
      assert.ok((await page.locator("#sourceList a").count()) >= 14);
      assert.equal(await page.locator('a[href*="demo"]').count(), 0);
      assert.equal(await page.locator('a[href*="#sim"]').count(), 0);
      assert.equal(await page.locator('a[href*="#machine"]').count(), 0);
      await page.locator('[data-view="learn"]').click();
      await page.screenshot({
        path: `test-results/learn-${width}.png`,
        fullPage: true,
      });
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${width}px: navigation, textbook, chapter TOC, glossary, quiz, resources, no overflow/errors`,
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

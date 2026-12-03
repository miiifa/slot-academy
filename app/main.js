import { chapters } from "./textbook.js";
import { dictionary } from "./glossary.js";
import { sources } from "./sources.js";
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const link = (text, href) => {
  const a = el("a", text);
  a.href = href;
  return a;
};
let chapter = chapters[0];
let quizIndex = 0,
  quizScore = 0,
  answered = false,
  quizPicked = null,
  quizFinished = false;
const QUIZ_KEY = "slot-academy.quiz.v1";
function saveQuiz() {
  try {
    localStorage.setItem(
      QUIZ_KEY,
      JSON.stringify({
        index: quizIndex,
        score: quizScore,
        picked: quizPicked,
        finished: quizFinished,
      }),
    );
  } catch {
    // 保存できなくても確認自体は続けられる。
  }
}
function loadQuiz() {
  try {
    const s = JSON.parse(localStorage.getItem(QUIZ_KEY));
    if (
      s &&
      Number.isInteger(s.index) &&
      s.index >= 0 &&
      s.index < chapters.length &&
      Number.isInteger(s.score) &&
      s.score >= 0 &&
      s.score <= chapters.length &&
      (s.picked === null || s.picked === 0 || s.picked === 1)
    ) {
      quizIndex = s.index;
      quizScore = s.score;
      quizPicked = s.picked;
      quizFinished = Boolean(s.finished);
    }
  } catch {
    // 壊れた保存値は無視して最初から始める。
  }
}
const ids = ["learn", "words", "quiz", "resources"];
function focusToc() {
  const panel = document.querySelector(".chapter-index");
  if (panel) panel.scrollIntoView({ block: "start" });
}
function route(focusGuide = false) {
  const [view, chapterId] = location.hash.slice(1).split("/");
  const active = ids.includes(view) ? view : "learn";
  if (active === "learn") {
    const found = chapterId
      ? chapters.find((c) => c.id === chapterId)
      : undefined;
    if (found) {
      chapter = found;
      renderChapter();
    } else {
      // 章指定なし・存在しない章IDでは、前の章を残したり第1章へ
      // 無言で飛ばしたりせず、目次を主役にする。
      renderTocGuide();
      if (focusGuide) focusToc();
    }
  }
  document.querySelectorAll("main>.view").forEach((n) => {
    n.classList.toggle("active", n.id === "view-" + active);
    n.hidden = n.id !== "view-" + active;
  });
  document.querySelectorAll("[data-view]").forEach((a) => {
    a.classList.toggle("active", a.dataset.view === active);
    if (a.dataset.view === active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}
function chapterHref(id) {
  return "#learn/" + id;
}
function chapterArticle(c) {
  const article = el("article");
  article.append(
    el("p", c.part + "編", "eyebrow"),
    el("h2", c.title),
    el("p", "学習目標：" + c.goal, "notice"),
    el("h3", "重要用語"),
  );
  const terms = el("p");
  c.terms.split("・").forEach((t, i) => {
    if (i) terms.append(" ／ ");
    const a = link(t, "#words");
    a.onclick = () => {
      $("termSearch").value = t;
      renderGlossary(t);
    };
    terms.append(a);
  });
  article.append(
    terms,
    el("h3", "仕組みと理由"),
    ...c.body.split("\n\n").map((p) => el("p", p)),
    el("h3", "図で確認"),
  );
  const diagram = el("div", undefined, "diagram");
  diagram.setAttribute("aria-label", "学習フロー");
  c.flow.forEach((step) => diagram.append(el("span", step)));
  article.append(diagram, el("h3", "具体例"), el("p", c.example));
  const details = el("details");
  details.append(el("summary", "復習：" + c.q), el("p", c.a));
  article.append(details);
  return article;
}
function renderChapter() {
  const target = $("chapterContent");
  target.replaceChildren(chapterArticle(chapter));
  $("chapterSelect").value = chapter.id;
  document.querySelectorAll("#chapterNav a").forEach((a) => {
    if (a.hash === chapterHref(chapter.id))
      a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  });
  // 目次パネル内だけをスクロールし、現在章を見える位置へ寄せる。
  const current = document.querySelector('#chapterNav a[aria-current="true"]');
  const panel = document.querySelector(".chapter-index");
  if (current && panel && panel.scrollHeight > panel.clientHeight) {
    panel.scrollTop =
      current.offsetTop - panel.clientHeight / 2 + current.clientHeight / 2;
  }
  const nav = el("div", undefined, "chapter-controls");
  const i = chapters.indexOf(chapter);
  if (i > 0) nav.append(link("← 前の章", chapterHref(chapters[i - 1].id)));
  nav.append(link("目次へ", "#learn"), link("入口へ", "index.html"));
  if (i < chapters.length - 1)
    nav.append(link("次の章 →", chapterHref(chapters[i + 1].id)));
  else nav.append(link("理解度を確認 →", "#quiz"));
  target.append(nav);
}
function renderTocGuide() {
  const target = $("chapterContent");
  const wrap = el("div");
  wrap.append(
    el("h2", "目次から章を選んでください"),
    el(
      "p",
      "教科書は全19章（基礎10章・応用9章）です。目次から読みたい章を選ぶと、ここに本文を表示します。",
    ),
    el(
      "p",
      "初めての人は第1章から順に、特定のテーマを知りたい人は目次から直接その章へ進んでください。",
    ),
  );
  target.replaceChildren(wrap);
  document
    .querySelectorAll("#chapterNav a")
    .forEach((a) => a.removeAttribute("aria-current"));
  $("chapterSelect").value = "";
}
const partRanges = {};
chapters.forEach((c, i) => {
  const range = (partRanges[c.part] ??= [i + 1, i + 1]);
  range[1] = i + 1;
});
let lastPart = "";
for (const c of chapters) {
  const option = el("option", c.part + "｜" + c.title);
  option.value = c.id;
  $("chapterSelect").append(option);
  if (c.part !== lastPart) {
    lastPart = c.part;
    const [from, to] = partRanges[c.part];
    $("chapterNav").append(
      el("p", `${c.part}編（第${from}〜${to}章）`, "toc-group"),
    );
  }
  $("chapterNav").append(link(c.title, chapterHref(c.id)));
}
$("chapterSelect").onchange = (e) => {
  location.hash = chapterHref(e.target.value);
};
function renderGlossary(q = "") {
  const target = $("glossary");
  target.replaceChildren();
  const list = dictionary.filter(([term, body]) =>
    (term + body).toLowerCase().includes(q.toLowerCase()),
  );
  $("glossaryCount").textContent = q
    ? `「${q}」の検索結果：${list.length}件`
    : `全${list.length}件`;
  list.forEach(([term, body]) => {
    const item = el("div", undefined, "term");
    item.append(el("b", term), el("p", body));
    target.append(item);
  });
  if (!list.length) {
    const p = el("p", "一致する用語がありません。各章の");
    p.append(link("章の重要用語", "#learn"), "も確認してください。");
    target.append(p);
  }
}
$("termSearch").oninput = (e) => renderGlossary(e.target.value);
const distractors = [
  "停止ボタンを押せば、未成立の役でも当たりを作れる。",
  "スマスロは物理メダルがないので、実際の遊技も無料。",
  "停止形は払い出された枚数のこと。",
  "目押しに成功するほどレア役の内部成立率が上がる。",
  "レア役が成立すれば、必ずCZやATへ進む。",
  "CZに入った時点で、ATとプラス収支が確定する。",
  "残り50と表示されていれば、どの機種でも必ず50G。",
  "演出が出た瞬間が必ず抽選した瞬間。",
  "ゾーンを通過するたび、次の当選が保証される。",
  "CZを経由しないATは必ず誤動作。",
  "出玉率110%は、毎日の勝率が110%という意味。",
  "設定示唆の意味は、どの機種でも同じ解釈でそのまま使える。",
  "平均期待値がプラスなら、今回の損失は発生しない。",
  "100Gで演出が出れば、モードと当選の両方が確定。",
  "画面上でATが終われば、すべての内部区間も必ず終わる。",
  "過去に負けた金額が大きいほど、次の抽選が有利になる。",
  "差枚グラフがプラスなら、貸出率や交換率を見なくても収支が分かる。",
  "独立1/100抽選なら、100回までには必ず当たる。",
  "複数のG数があったら、最大の数字を天井計算に使えばよい。",
  "教材の成功率から、実機の設定を推測できる。",
  "リール配列は全機種共通なので、他機種の配列で覚えても同じ。",
  "CZ間G、AT間G、液晶Gはすべて同じ値になる。",
  "教材に書かれた数値は、そのまま実機の仕様を表す。",
  "教材に登場するG数は、実機の初期G数と同じ意味を持つ。",
  "上位CZに入った時点で、上位ATが確定する。",
  "引き戻し区間を回し切れば、必ず収支がプラスになる。",
  "原稿に確認日があれば、今回も再確認できたことになる。",
  "過去の結果の並びから、次回の抽選結果を予測できる。",
];
function updateQuizCounter() {
  $("quizCounter").textContent =
    quizIndex + 1 + " / " + chapters.length + "問｜正解 " + quizScore;
}
function showAnswer(picked, restoring = false) {
  const c = chapters[quizIndex];
  const correctIndex = quizIndex % 2;
  answered = true;
  quizPicked = picked;
  if (!restoring && picked === correctIndex) quizScore++;
  updateQuizCounter();
  $("feedback").textContent =
    (picked === correctIndex ? "正解。" : "不正解。") + c.a;
  [...$("choices").children].forEach((n, j) => {
    n.disabled = true;
    n.classList.toggle("correct", j === correctIndex);
    n.classList.toggle("incorrect", j === picked && picked !== correctIndex);
  });
  $("quizChapter").hidden = false;
  $("quizNext").disabled = false;
  saveQuiz();
}
function renderQuiz() {
  answered = false;
  const picked = quizPicked;
  quizPicked = null;
  const c = chapters[quizIndex];
  updateQuizCounter();
  $("question").textContent = c.q;
  $("feedback").textContent = "";
  $("choices").replaceChildren();
  $("quizNext").disabled = true;
  $("quizChapter").hidden = true;
  $("quizChapter").href = chapterHref(c.id);
  const correctIndex = quizIndex % 2;
  const answers =
    correctIndex === 0
      ? [c.a, distractors[quizIndex]]
      : [distractors[quizIndex], c.a];
  answers.forEach((text, i) => {
    const b = el("button", text, "quiz-choice");
    b.onclick = () => {
      if (answered) return;
      showAnswer(i);
    };
    $("choices").append(b);
  });
  if (picked !== null) showAnswer(picked, true);
}
function renderQuizFinish() {
  updateQuizCounter();
  $("question").textContent =
    "全" + chapters.length + "問終了：" + quizScore + "問正解";
  $("choices").replaceChildren();
  $("feedback").textContent =
    "関連する章を読み返し、自分の言葉で説明できるか確認してください。";
  $("quizChapter").href = chapterHref(chapters[quizIndex].id);
  $("quizChapter").hidden = false;
  $("quizNext").disabled = true;
}
$("quizNext").onclick = () => {
  if (!answered) return;
  if (quizIndex === chapters.length - 1) {
    quizFinished = true;
    saveQuiz();
    renderQuizFinish();
  } else {
    quizIndex++;
    quizPicked = null;
    saveQuiz();
    renderQuiz();
  }
};
$("quizRestart").onclick = () => {
  quizIndex = 0;
  quizScore = 0;
  quizPicked = null;
  quizFinished = false;
  saveQuiz();
  renderQuiz();
};
$("printBook").onclick = () => {
  location.hash = "#learn";
  route();
  $("chapterContent").replaceChildren(...chapters.map(chapterArticle));
  window.print();
  renderChapter();
};
function renderSources() {
  const list = $("sourceList");
  if (!list) return;
  for (const s of sources) {
    const item = el("li");
    const a = link(s.name, s.url);
    a.target = "_blank";
    a.rel = "noopener";
    item.append(
      a,
      el(
        "span",
        s.status + "（確認日：" + (s.checked ?? "未確認") + "）",
        "src-status",
      ),
    );
    list.append(item);
  }
}
// 同じハッシュへのリンク（例：資料ビュー表示中のフッター「資料について」）は
// hashchange が発火せず無反応になるため、クリックで明示的に再表示する。
document.querySelectorAll(".nav a, .footer a").forEach((a) => {
  a.addEventListener("click", (e) => {
    if (!a.hash || a.hash !== location.hash) return;
    e.preventDefault();
    route(a.hash === "#learn");
    const active = document.querySelector("main>.view.active");
    if (active) active.scrollIntoView({ block: "start" });
  });
});
window.addEventListener("hashchange", () =>
  route(location.hash === "#learn" || location.hash === "#learn/"),
);
loadQuiz();
renderGlossary();
renderSources();
renderChapter();
if (quizFinished) renderQuizFinish();
else renderQuiz();
route();

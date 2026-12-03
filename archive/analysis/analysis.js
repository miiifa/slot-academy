// 保管用アーカイブ：分析ツール一式。
// 2026-12-03、教科書サイトから切り離した（ユーザーの指示：機種特化コンテンツは
// Space 側へ寄せる）。サイトのどのコードからも読み込まれず、
// scripts/build.mjs の配信対象にも含まれない。
// 将来 Space 側へ移す可能性があるため、当時の内容のまま保持する。
import {
  PROFILE_KEY, LOG_KEY, itemsOf, profileName, tableSettings, countKeyValid, isDate,
  validateProfile, readProfiles, readLog, save, nearQuota, whole, optionalWhole,
  validateSession, difference, yenDifference, exportCsv, importCsv, sameSession, inspectItem, estimate
} from './analysis-data.js';

const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 3 });
const sessionPicks = new Set();
let profiles = [];
let sessions = [];
let profile = null;
let recordInputs = new Map();
let estimateInputs = new Map();
let logReadable = true;
let profilesReadable = true;

function node(tag, content) {
  const element = document.createElement(tag);
  if (content !== undefined) element.textContent = content;
  return element;
}

function table(target, caption, headers, rows) {
  if (!rows.length) {
    target.replaceChildren(node('p', '表示できるデータがありません。'));
    return;
  }
  const wrapper = node('div');
  wrapper.className = 'table-scroll';
  wrapper.tabIndex = 0;
  wrapper.setAttribute('role', 'region');
  wrapper.setAttribute('aria-label', caption);
  const grid = node('table');
  const head = node('thead');
  const header = node('tr');
  for (const label of headers) {
    const cell = node('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  head.append(header);
  const body = node('tbody');
  for (const values of rows) {
    const row = node('tr');
    for (const value of values) {
      const cell = node('td');
      cell.append(value);
      row.append(cell);
    }
    body.append(row);
  }
  grid.append(node('caption', caption), head, body);
  wrapper.append(grid);
  target.replaceChildren(wrapper);
}

function handle(id, action) {
  const status = $(id);
  return async event => {
    status.textContent = '';
    status.classList.remove('warning');
    try {
      await action(event);
    } catch (error) {
      status.textContent = error.message;
      status.classList.add('warning');
    }
  };
}

function selectTool(tool) {
  $('record').hidden = tool !== 'c';
  $('estimate').hidden = tool !== 'a';
  $('show-c').setAttribute('aria-pressed', String(tool === 'c'));
  $('show-a').setAttribute('aria-pressed', String(tool === 'a'));
}

function countFields(items) {
  const fields = new Map();
  for (const item of items) {
    if (item.countable) fields.set(item.countKey, item.name);
  }
  for (const item of items) {
    if (item.countable && item.kind === 'perParentEvent' && !fields.has(item.denominator)) {
      fields.set(item.denominator, '親イベント回数');
    }
  }
  return fields;
}

function addCountField(target, inputs, key, label) {
  const wrapper = node('label', label === key ? key : label + '（' + key + '）');
  const input = node('input');
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = '0';
  input.step = '1';
  wrapper.append(input);
  target.append(wrapper);
  inputs.set(key, input);
}

function inputCounts(inputs) {
  return Object.fromEntries([...inputs].flatMap(([key, input]) => {
    if (input.validity.badInput) throw new Error(key + ' の回数が不正です。');
    const value = optionalWhole(input.value, key);
    return value === null ? [] : [[key, value]];
  }));
}

function renderProfileOptions(selected) {
  const placeholder = node('option', '機種を選択');
  placeholder.value = '';
  const select = $('profile');
  select.replaceChildren(placeholder, ...profiles.map(entry => {
    const option = node('option', profileName(entry) + '（' + entry.id + '）');
    option.value = entry.id;
    return option;
  }));
  select.value = selected ?? '';
  selectProfile();
}

function itemEntries(item) {
  return Object.entries(item.values).filter(([setting]) => /^[1-6]$/.test(setting));
}

function selectProfile() {
  profile = profiles.find(entry => entry.id === $('profile').value) ?? null;
  const items = itemsOf(profile);
  const checked = [...new Set(items.flatMap(item => itemEntries(item)
    .map(([, value]) => value?.checked).filter(isDate)))].sort();
  const missingDate = items.some(item => !itemEntries(item).length ||
    itemEntries(item).some(([, value]) => !isDate(value?.checked)));
  $('profile-meta').textContent = profile
    ? profileName(profile) + '（ID ' + profile.id + '）｜設定別確率テーブルの照合日 ' +
      ([...checked, ...(missingDate ? ['未記録あり'] : [])].join('、') || '—')
    : 'JSON を読み込んで機種を選択してください。';
  $('session-fields').disabled = !profile || !logReadable;
  $('record-reason').textContent = !profile
    ? '機種プロファイルを選択すると入力できます。'
    : !logReadable
      ? '保存済み記録を読み込めなかったため、記録は無効です。'
      : '';
  const hasTable = Boolean(profile?.analysis?.settingTables);
  $('estimate-fields').disabled = !hasTable || !items.length;
  $('estimate-reason').textContent = !profile ? '先に機種プロファイルを選択してください。'
    : !hasTable || !items.length ? '設定別確率テーブルが未登録です。' : '';
  $('estimate-reason-near').textContent = $('estimate-reason').textContent;
  $('estimate-form').reset();
  $('results').replaceChildren();
  $('estimate-status').textContent = '';
  $('record-counts').replaceChildren();
  $('estimate-counts').replaceChildren();
  recordInputs = new Map();
  estimateInputs = new Map();
  for (const [key, label] of countFields(items)) {
    addCountField($('record-counts'), recordInputs, key, label);
    addCountField($('estimate-counts'), estimateInputs, key, label);
  }
  renderSummaries();
}

function machineName(id) {
  const entry = profiles.find(candidate => candidate.id === id);
  return entry ? profileName(entry) : id + '（プロファイル未読込）';
}

function rollup(records) {
  return records.reduce((summary, record) => {
    summary.games += record.totalGames;
    summary.yen += yenDifference(record);
    summary.medals += difference(record);
    return summary;
  }, { games: 0, yen: 0, medals: 0 });
}

function group(records, keyOf) {
  const groups = new Map();
  for (const record of records) {
    const key = keyOf(record);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return groups;
}

function measured(records, key, parent = null) {
  let count = 0;
  let trials = 0;
  let games = 0;
  for (const record of records) {
    if (!Object.hasOwn(record.counts, key) || (parent && !Object.hasOwn(record.counts, parent))) continue;
    const n = parent ? record.counts[parent] : record.totalGames;
    const k = record.counts[key];
    if (n === 0 || k > n) continue;
    count += k;
    trials += n;
    games += record.totalGames;
  }
  if (!trials) return 'データ不足（0 G）';
  const denominator = parent ? fmt.format(trials) + ' 親イベント・' : '';
  return pct.format(count / trials) + '（' + fmt.format(count) + ' 回／' +
    denominator + fmt.format(games) + ' G）';
}

function money(summary) {
  return [fmt.format(summary.yen), fmt.format(summary.medals)];
}

function renderSummaries() {
  const machineRows = [...group(sessions, record => record.profileId)].map(([id, records]) => {
    const summary = rollup(records);
    const items = itemsOf(profiles.find(entry => entry.id === id));
    const rate = key => measured(records,
      items.find(item => item.countable && item.kind === 'perGame' && item.countKey.toLowerCase() === key)?.countKey ?? key);
    return [machineName(id), String(records.length), fmt.format(summary.games), ...money(summary), rate('cz'), rate('st')];
  });
  table($('machine-summary'), '全期間の機種別集計',
    ['機種', '件数', '総回転数（G）', '収支（円）', '差枚', 'CZ 実測', 'ST 実測'], machineRows);

  const selected = sessions.filter(record => record.profileId === profile?.id);
  const items = itemsOf(profile);
  const settings = tableSettings(items);
  $('comparison-base').textContent = profile
    ? '自分のサンプルでは、総回転数 ' + fmt.format(rollup(selected).games) +
      ' G。各項目の実測は分母と回数が記録されたセッションで集計します。'
    : '機種を選択してください。';
  table($('comparison'), '実測と設定別確率',
    ['項目', '実測（観測分のみ）', '設定 1〜6 の範囲（登録済み候補）'],
    items.filter(item => item.countable).map(item => {
      const reason = inspectItem(item, settings);
      const values = reason ? [] : settings.map(key => item.values[key].value);
      return [item.name, measured(selected, item.countKey, item.kind === 'perParentEvent' ? item.denominator : null),
        reason || range(values, pct)];
    }));

  const conditionRows = [];
  for (const [kind, groups] of [
    ['朝一', group(selected, s => s.startCondition.morning === null ? '未記録' :
      s.startCondition.morning ? '朝一' : 'それ以外')],
    ['スルー', group(selected, s => s.startCondition.through === null ? '未記録' :
      s.startCondition.through + ' 回')]
  ]) {
    for (const [key, records] of groups) {
      const summary = rollup(records);
      const enough = records.length >= 3 && summary.games >= 1000;
      conditionRows.push([kind + '・' + key, String(records.length), fmt.format(summary.games),
        ...(enough ? money(summary) : ['データ不足', 'データ不足'])]);
    }
  }
  const headers = ['区分', '件数', '総回転数（G）', '収支（円）', '差枚'];
  table($('conditions'), '開始条件別集計', headers, conditionRows);
  table($('months'), '月別集計', headers,
    [...group(sessions, s => s.date.slice(0, 7))].sort(([a], [b]) => b.localeCompare(a))
      .map(([month, records]) => {
        const summary = rollup(records);
        return [month, String(records.length), fmt.format(summary.games), ...money(summary)];
      }));
}

function renderSessions() {
  const target = $('sessions');
  target.replaceChildren();
  if (!sessions.length) target.append(node('p', '保存済みのセッションはありません。'));
  const ordered = [...sessions].sort((a, b) => b.date.localeCompare(a.date));
  for (const s of ordered) {
    const label = s.date + '｜' + machineName(s.profileId);
    const detail = node('details');
    detail.append(node('summary', label + '｜' + fmt.format(s.totalGames) + ' G'));
    const pickLabel = node('label');
    pickLabel.className = 'pick';
    const pick = node('input');
    pick.type = 'checkbox';
    pick.checked = sessionPicks.has(s.id);
    pick.addEventListener('change', () => {
      if (pick.checked) sessionPicks.add(s.id);
      else sessionPicks.delete(s.id);
      $('combine').disabled = sessionPicks.size < 2;
    });
    pickLabel.append(pick, '合算に含める（' + label + '）');
    const text = node('p', [
      s.store && '店舗 ' + s.store,
      '投資 ' + fmt.format(s.investYen) + ' 円／回収 ' + fmt.format(s.recoveredMedals) +
        ' 枚／差枚 ' + fmt.format(difference(s)) + ' 枚',
      Object.entries(s.counts).map(([key, count]) => key + ' ' + fmt.format(count) + ' 回').join('、'),
      '朝一 ' + (s.startCondition.morning === null ? '未記録' : s.startCondition.morning ? 'はい' : 'いいえ'),
      'スルー ' + (s.startCondition.through ?? '—') + '／開始 G ' + (s.startCondition.startGames ?? '—'),
      'やめ G ' + (s.endCondition.endGames ?? '—') + (s.endCondition.note ? '／' + s.endCondition.note : ''),
      s.memo && 'メモ ' + s.memo
    ].filter(Boolean).join('\n'));
    text.className = 'session-note';
    const button = node('button', 'このセッションで設定推測');
    button.type = 'button';
    button.addEventListener('click', handle('transfer-status', () => transfer([s])));
    detail.append(text, pickLabel, button);
    target.append(detail);
  }
  $('combine').disabled = sessionPicks.size < 2;
  $('export').disabled = !logReadable;
}

function range(values, formatter) {
  if (!values.length) return '—';
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? formatter.format(min) : formatter.format(min) + '〜' + formatter.format(max);
}

const statusLabels = { primary: '一次情報', secondary: '二次情報', unverified: '未確認', teaching: '教材用' };

function provenance(item) {
  const list = node('ul');
  for (const [setting, value] of itemEntries(item)) {
    const line = node('li', '設定 ' + setting + '｜' +
      (Object.hasOwn(statusLabels, value?.status) ? statusLabels[value.status] : '未確認') +
      '｜' + (isDate(value?.checked) ? value.checked : '照合日なし') + '｜');
    const ids = Array.isArray(value?.sourceIds) ? value.sourceIds.filter(id => typeof id === 'string' && id.trim()) : [];
    ids.forEach((id, index) => {
      const registry = profile.sources ?? profile.sourceRegistry;
      const source = Array.isArray(registry) ? registry.find(entry => entry?.id === id)
        : registry && Object.hasOwn(registry, id) ? registry[id] : null;
      const title = source?.title?.value ?? source?.title ?? source?.name?.value ?? source?.name;
      if (index) line.append('、');
      line.append(id + (typeof title === 'string' ? '（' + title + '）' : ''));
    });
    if (!ids.length) line.append('出典なし');
    list.append(line);
  }
  return list.childElementCount ? list : '—';
}

function renderEstimate(games, result) {
  const target = $('results');
  target.replaceChildren();
  if (games < 1000) {
    const warning = node('p', 'データ量が少なく、結果は大きくぶれます。参考程度にしてください');
    warning.className = 'warning';
    target.append(warning);
  }
  target.append(node('p', '総回転数 ' + fmt.format(games) + ' G'));
  if (result.allZero) {
    target.append(node('p', '何も起きていないこと自体が情報です。すべて 0 回の観測は解釈が難しいため、参考程度にしてください。'));
  }
  if (!result.posterior.length) target.append(node('p', '設定どうしを比較できる観測項目がありません。'));
  result.posterior.forEach((probability, index) => {
    const label = '設定 ' + result.settings[index];
    const bar = node('progress');
    bar.max = 1;
    bar.value = probability;
    bar.setAttribute('aria-label', label + 'の事後確率');
    const row = node('div');
    row.className = 'posterior';
    row.append(node('span', label), bar, node('span', pct.format(probability)));
    target.append(row);
  });
  const breakdown = node('div');
  table(breakdown, '項目ごとの内訳', ['項目', '観測回数／分母', '期待回数', '参加／除外', '確認状態・照合日・出典 ID'],
    result.rows.map(({ item, k, n, expected, reason }) => [
      item.name, (k === null ? '—' : fmt.format(k)) + '／' + (n === null ? '—' : fmt.format(n)),
      range(expected, fmt),
      (reason || '計算に使用') + (expected.length && Math.max(...expected) < 5 ? '。この項目はまだ効いていません' : ''),
      provenance(item)
    ]));
  target.append(breakdown);
}

function transfer(records) {
  const id = records[0].profileId;
  if (records.some(record => record.profileId !== id)) throw new Error('同じ機種のセッションを選んでください。');
  const entry = profiles.find(candidate => candidate.id === id);
  if (!entry) throw new Error('先に対象機種のプロファイルを読み込んでください。');
  if ($('profile').value !== id) {
    $('profile').value = id;
    selectProfile();
  }
  $('estimate-form').reset();
  $('results').replaceChildren();
  $('estimate-status').textContent = '';
  $('estimate-games').value = rollup(records).games;
  for (const [key, input] of estimateInputs) {
    // 空欄を 0 回と解釈すると、合算された分母と観測期間が揃わない。
    if (records.every(record => Object.hasOwn(record.counts, key))) {
      input.value = records.reduce((sum, record) => sum + record.counts[key], 0);
    }
  }
  selectTool('a');
  $('estimate-heading').focus();
  if (!$('estimate-fields').disabled) {
    const missing = [...estimateInputs.values()].some(input => input.value === '');
    $('estimate-status').textContent = records.length + ' 件の実戦記録を取り込みました。' +
      (missing ? '未記録のカウントは空欄です。' : '');
  }
}

function updateQuota() {
  try {
    $('quota').hidden = !nearQuota();
  } catch {
    // 保存の可否は各操作のエラー表示で知らせる。
  }
}

function updateStorage(key, action) {
  // Serialize read-modify-write across tabs where Web Locks are available.
  return navigator.locks ? navigator.locks.request(key, action) : action();
}

function saveSessions(updated) {
  save(LOG_KEY, { version: 1, sessions: updated });
  sessions = updated;
  renderSessions();
  renderSummaries();
  updateQuota();
}

function localToday() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')].join('-');
}

function updateDifference() {
  try {
    const investYen = whole($('invest').value, '投資');
    const recoveredMedals = whole($('recovered').value, '回収');
    $('difference').value = fmt.format(difference({ investYen, recoveredMedals })) + ' 枚';
  } catch {
    $('difference').value = '—';
  }
}

$('show-c').addEventListener('click', () => selectTool('c'));
$('show-a').addEventListener('click', () => selectTool('a'));
$('profile').addEventListener('change', selectProfile);
$('profile-file').addEventListener('change', handle('profile-status', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('機種プロファイルを有効な JSON として読み込めません。');
  }
  const entry = validateProfile(parsed);
  await updateStorage(PROFILE_KEY, () => {
    const updated = [...readProfiles().filter(candidate => candidate.id !== entry.id), entry];
    save(PROFILE_KEY, updated);
    profiles = updated;
    renderProfileOptions(entry.id);
    updateQuota();
    $('profile-status').textContent = 'プロファイルを保存しました。';
  });
}));
window.addEventListener('storage', handle('profile-status', event => {
  if (event.key === PROFILE_KEY || event.key === null) {
    profiles = readProfiles();
    renderProfileOptions($('profile').value);
  }
  if (event.key === LOG_KEY || event.key === null) {
    sessions = readLog().sessions;
    renderSessions();
    renderSummaries();
  }
  updateQuota();
}));

$('add-count').addEventListener('click', handle('record-status', () => {
  const input = $('custom-key');
  const key = input.value.trim();
  if (!countKeyValid(key)) throw new Error('カウントのキーは英数字・ハイフン・下線で入力してください。');
  if (!recordInputs.has(key)) addCountField($('record-counts'), recordInputs, key, key);
  input.value = '';
  recordInputs.get(key).focus();
}));
for (const id of ['invest', 'recovered']) $(id).addEventListener('input', updateDifference);
$('session-form').addEventListener('submit', handle('record-status', async event => {
  event.preventDefault();
  if (!profile || !logReadable) return;
  const session = validateSession({
    id: globalThis.crypto?.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)),
      value => value.toString(16).padStart(8, '0')).join(''),
    date: $('date').value, profileId: profile.id, store: $('store').value,
    totalGames: whole($('total-games').value, '総回転数'),
    investYen: whole($('invest').value, '投資'),
    recoveredMedals: whole($('recovered').value, '回収'),
    counts: inputCounts(recordInputs),
    startCondition: { morning: $('morning').value === '' ? null : $('morning').value === 'true',
      through: optionalWhole($('through').value, 'スルー回数'),
      startGames: optionalWhole($('start-games').value, '開始 G') },
    endCondition: { endGames: optionalWhole($('end-games').value, 'やめ G'), note: $('end-note').value },
    memo: $('memo').value
  });
  $('session-fields').disabled = true;
  try {
    await updateStorage(LOG_KEY, () => {
      saveSessions([...readLog().sessions, session]);
      event.target.reset();
      $('date').value = localToday();
      updateDifference();
      $('record-status').textContent = 'セッションを保存しました。';
    });
  } finally {
    $('session-fields').disabled = !profile || !logReadable;
  }
}));

$('export').addEventListener('click', handle('csv-status', () => {
  const url = URL.createObjectURL(new Blob([exportCsv(readLog().sessions)], { type: 'text/csv;charset=utf-8' }));
  const link = node('a');
  link.href = url;
  link.download = 'slot-academy-playlog.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}));
$('csv-file').addEventListener('change', handle('csv-status', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const incoming = importCsv(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
  await updateStorage(LOG_KEY, () => {
    const existing = readLog().sessions;
    const known = new Map(existing.map(session => [session.id, session]));
    const added = incoming.filter(session => {
      const previous = known.get(session.id);
      if (!previous) return true;
      if (!sameSession(previous, session)) throw new Error('同じ ID に異なる記録があります。CSV の取り込みを中止しました。');
      return false;
    });
    if (added.length) saveSessions([...existing, ...added]);
    $('csv-status').textContent = '追加 ' + added.length + ' 件／取り込み済み ' + (incoming.length - added.length) + ' 件';
  });
}));
$('combine').addEventListener('click', handle('transfer-status', () => {
  const records = sessions.filter(record => sessionPicks.has(record.id));
  if (records.length >= 2) transfer(records);
}));
$('estimate-form').addEventListener('submit', handle('estimate-status', event => {
  event.preventDefault();
  if ($('estimate-fields').disabled) return;
  $('results').replaceChildren();
  const games = whole($('estimate-games').value, '総回転数', 1);
  renderEstimate(games, estimate(itemsOf(profile), games, inputCounts(estimateInputs)));
}));

try {
  profiles = readProfiles();
} catch (error) {
  profilesReadable = false;
  $('profile-status').textContent = error.message;
}
try {
  sessions = readLog().sessions;
} catch (error) {
  logReadable = false;
  $('record-status').textContent = error.message;
}
$('profile-file').disabled = !profilesReadable;
$('csv-file').disabled = !logReadable;
$('date').value = localToday();
renderProfileOptions(profiles[0]?.id);
renderSessions();
updateQuota();

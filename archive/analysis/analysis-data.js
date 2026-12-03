// 保管用アーカイブ：分析ツール一式。
// 2026-12-03、教科書サイトから切り離した（ユーザーの指示：機種特化コンテンツは
// Space 側へ寄せる）。サイトのどのコードからも読み込まれず、
// scripts/build.mjs の配信対象にも含まれない。
// 将来 Space 側へ移す可能性があるため、当時の内容のまま保持する。
export const PROFILE_KEY = 'slot-academy.profiles.v1';
export const LOG_KEY = 'slot-academy.playlog.v1';
export const YEN_PER_MEDAL = 20;
export const itemsOf = profile => profile?.analysis?.settingTables?.items ?? [];
const unwrap = field => field && typeof field === 'object' ? field.value : field;
export const profileName = profile => unwrap(profile.name) ?? profile.id;
export const tableSettings = items => [...new Set(items.flatMap(item => Object.keys(item.values)))]
  .filter(key => /^[1-6]$/.test(key)).sort();
export const countKeyValid = key => /^[a-zA-Z0-9_-]+$/.test(key);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function validateProfile(profile) {
  if (!isRecord(profile) || typeof profile.id !== 'string' || !profile.id.trim() ||
      typeof profileName(profile) !== 'string' || !profileName(profile).trim() ||
      ('analysis' in profile && !isRecord(profile.analysis))) {
    throw new Error('機種プロファイルの ID・名称または analysis の形式が不正です。');
  }
  if (!profile.analysis || !('settingTables' in profile.analysis)) return profile;
  if (!Array.isArray(profile.analysis.settingTables?.items)) {
    throw new Error('analysis.settingTables.items に配列が必要です。');
  }
  for (const item of itemsOf(profile)) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string' ||
        typeof item.countKey !== 'string' || !countKeyValid(item.countKey) ||
        typeof item.countable !== 'boolean' || !isRecord(item.values) ||
        !['perGame', 'perParentEvent'].includes(item.kind) ||
        (item.kind === 'perGame' ? item.denominator !== 'games' :
          typeof item.denominator !== 'string' || !countKeyValid(item.denominator) ||
          item.denominator === item.countKey)) {
      throw new Error('設定別確率テーブルの項目形式が不正です。');
    }
  }
  return profile;
}

export function readProfiles() {
  const profiles = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '[]');
  if (!Array.isArray(profiles)) throw new Error('保存済みプロファイルの形式が不明です。');
  return profiles.map(validateProfile);
}

export function readLog() {
  const log = JSON.parse(localStorage.getItem(LOG_KEY) ?? '{"version":1,"sessions":[]}');
  if (log?.version !== 1 || !Array.isArray(log.sessions)) {
    throw new Error('保存済み記録の形式が未対応です。既存データは保持されています。');
  }
  log.sessions.forEach(validateSession);
  return log;
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (error.name === 'QuotaExceededError') {
      throw new Error('端末の保存容量が不足しています。既存の記録を CSV でエクスポートしてください。');
    }
    throw error;
  }
}

export function nearQuota() {
  let bytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    bytes += 2 * (key.length + (localStorage.getItem(key)?.length ?? 0));
  }
  return bytes >= 4 * 1024 * 1024;
}

export function whole(value, label, minimum = 0) {
  if ((typeof value !== 'string' && typeof value !== 'number') ||
      !/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < minimum) {
    throw new Error(label + 'は ' + minimum + ' 以上の整数で入力してください。');
  }
  return Number(value);
}

export function optionalWhole(value, label) {
  return value === '' || value == null ? null : whole(value, label);
}

export function validateSession(session) {
  if (!isDate(session.date)) throw new Error('日付が不正です。');
  for (const key of ['id', 'profileId', 'store', 'memo']) {
    if (typeof session[key] !== 'string' || (['id', 'profileId'].includes(key) && !session[key].trim())) {
      throw new Error('記録の項目が不正です。');
    }
  }
  for (const key of ['totalGames', 'investYen', 'recoveredMedals']) {
    if (!Number.isSafeInteger(session[key]) || session[key] < 0) throw new Error('記録の数値が不正です。');
  }
  if (!isRecord(session.counts) || !isRecord(session.startCondition) || !isRecord(session.endCondition) ||
      ![true, false, null].includes(session.startCondition.morning) ||
      typeof session.endCondition.note !== 'string') throw new Error('記録の条件が不正です。');
  for (const [key, value] of Object.entries(session.counts)) {
    if (!countKeyValid(key) || !Number.isSafeInteger(value) || value < 0) throw new Error('カウントが不正です。');
  }
  for (const value of [session.startCondition.through, session.startCondition.startGames, session.endCondition.endGames]) {
    if (value !== null && (!Number.isSafeInteger(value) || value < 0)) throw new Error('開始・終了条件の数値が不正です。');
  }
  return session;
}

export const difference = session => session.recoveredMedals - session.investYen / YEN_PER_MEDAL;
export const yenDifference = session => session.recoveredMedals * YEN_PER_MEDAL - session.investYen;

const columns = ['id', 'date', 'profileId', 'store', 'totalGames', 'investYen', 'recoveredMedals',
  'netMedals', 'morning', 'through', 'startGames', 'endGames', 'endNote', 'memo'];
const formula = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u;
const protect = value => value.startsWith("'") || formula.test(value) ? "'" + value : value;
const unprotect = value => value.startsWith("'") ? value.slice(1) : value;
const csvCell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';

export function exportCsv(sessions) {
  const keys = [...new Set(sessions.flatMap(session => Object.keys(session.counts)))].sort();
  const rows = [[...columns, ...keys.map(key => 'count_' + key)]];
  for (const s of sessions) {
    rows.push([protect(s.id), s.date, protect(s.profileId), protect(s.store), s.totalGames,
      s.investYen, s.recoveredMedals, difference(s), s.startCondition.morning, s.startCondition.through,
      s.startCondition.startGames, s.endCondition.endGames, protect(s.endCondition.note),
      protect(s.memo), ...keys.map(key => Object.hasOwn(s.counts, key) ? s.counts[key] : '')]);
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function csvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let state = 'start';
  const endField = () => {
    row.push(field);
    field = '';
    state = 'start';
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (state === 'quoted') {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        state = 'closed';
      } else {
        field += char;
      }
    } else if (char === ',') {
      endField();
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      endField();
      rows.push(row);
      row = [];
    } else if (char === '"' && state === 'start') {
      state = 'quoted';
    } else if (state === 'closed' || char === '"') {
      throw new Error('CSV の引用符が不正です。');
    } else {
      state = 'plain';
      field += char;
    }
  }
  if (state === 'quoted') throw new Error('CSV の引用符が閉じていません。');
  if (row.length || state !== 'start') {
    endField();
    rows.push(row);
  }
  return rows;
}

export function importCsv(text) {
  const [header = [], ...rows] = csvRows(text.replace(/^\uFEFF/, ''));
  const keys = header.slice(columns.length).map(column => column.startsWith('count_') ? column.slice(6) : '');
  if (!columns.every((column, index) => column === header[index]) ||
      keys.some(key => !countKeyValid(key)) || new Set(keys).size !== keys.length) {
    throw new Error('このページから出力した CSV のヘッダが必要です。');
  }
  const ids = new Set();
  return rows.map((row, index) => {
    try {
      if (row.length !== header.length) throw new Error('列数が一致しません。');
      const [id, date, profileId, store, games, invest, recovered, net, morning, through,
        startGames, endGames, note, memo, ...counts] = row;
      if (!['', 'true', 'false'].includes(morning)) throw new Error('朝一の値が不正です。');
      const session = validateSession({
        id: unprotect(id), date, profileId: unprotect(profileId), store: unprotect(store),
        totalGames: whole(games, '総回転数'), investYen: whole(invest, '投資'),
        recoveredMedals: whole(recovered, '回収'),
        counts: Object.fromEntries(keys.flatMap((key, i) => counts[i] === '' ? [] : [[key, whole(counts[i], key)]])),
        startCondition: { morning: morning === '' ? null : morning === 'true',
          through: optionalWhole(through, 'スルー回数'), startGames: optionalWhole(startGames, '開始 G') },
        endCondition: { endGames: optionalWhole(endGames, 'やめ G'), note: unprotect(note) },
        memo: unprotect(memo)
      });
      if (net === '' || Number(net) !== difference(session)) throw new Error('差枚が投資・回収と一致しません。');
      if (ids.has(session.id)) throw new Error('セッション ID が重複しています。');
      ids.add(session.id);
      return session;
    } catch (error) {
      throw new Error('CSV のデータ行 ' + (index + 1) + '：' + error.message);
    }
  });
}

export function sameSession(first, second) {
  return exportCsv([first]) === exportCsv([second]);
}

function entryReason(entry) {
  if (entry?.status === 'teaching') return '教材用の値のため計算に使っていません';
  if (!['primary', 'secondary'].includes(entry?.status)) return '未確認のため計算に使っていません';
  if (!isDate(entry.checked) || !Array.isArray(entry.sourceIds) || !entry.sourceIds.length ||
      entry.sourceIds.some(id => typeof id !== 'string' || !id.trim())) {
    return '照合日または出典が不足しているため除外';
  }
  if (!Number.isFinite(entry.value) || entry.value < 0 || entry.value > 1) return '確率値が不正なため除外';
  return '';
}

export function inspectItem(item, settings) {
  const entries = settings.filter(key => Object.hasOwn(item.values, key)).map(key => item.values[key]);
  const reasons = entries.map(entryReason).filter(Boolean);
  if (!settings.length || settings.some(key => !Object.hasOwn(item.values, key))) {
    reasons.unshift('設定の一部に値がないため項目ごと除外');
  }
  if (!item.countable) reasons.unshift('観測カウントの対象外');
  return [...new Set(reasons)].join('。');
}

function logLikelihood(k, n, p) {
  const successes = k === 0 ? 0 : k * Math.log(p);
  const failures = n === k ? 0 : (n - k) * Math.log1p(-p);
  return successes + failures;
}

export function estimate(items, games, counts) {
  games = whole(games, '総回転数', 1);
  counts = Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, whole(value, key)]));
  const settings = tableSettings(items);
  const likelihoods = settings.map(() => 0);
  const rows = items.map(item => {
    const k = Object.hasOwn(counts, item.countKey) ? counts[item.countKey] : null;
    const n = item.kind === 'perGame' ? games :
      (Object.hasOwn(counts, item.denominator) ? counts[item.denominator] : null);
    if (k !== null && n !== null && k > n) throw new Error(item.name + 'の観測回数が分母を超えています。');
    let reason = inspectItem(item, settings);
    const probabilities = reason ? [] : settings.map(key => item.values[key].value);
    const expected = n === null ? [] : probabilities.map(p => n * p);
    if (!reason) {
      if (k === null || n === null) reason = '観測回数または分母が未入力';
      else if (n === 0) reason = '親イベントの観測が 0 回';
      else if (probabilities.every(p => p === probabilities[0])) {
        if (logLikelihood(k, n, probabilities[0]) === -Infinity) {
          throw new Error(item.name + 'の観測は全候補の確率表と両立しません。');
        }
        reason = '全候補で確率が同じため設定差に寄与しません';
      } else {
        probabilities.forEach((p, index) => { likelihoods[index] += logLikelihood(k, n, p); });
      }
    }
    return { item, k, n, expected, reason };
  });
  const peak = Math.max(...likelihoods);
  if (!rows.some(row => !row.reason)) return { rows, settings, likelihoods, posterior: [], allZero: false };
  if (!Number.isFinite(peak)) throw new Error('すべての設定候補で、入力した観測が確率表と両立しません。');
  const weights = likelihoods.map(value => Math.exp(value - peak));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return { rows, settings, likelihoods, posterior: weights.map(value => value / total),
    allZero: rows.some(row => row.k !== null) && rows.every(row => row.k === null || row.k === 0) };
}

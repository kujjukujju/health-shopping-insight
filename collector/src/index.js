// 건강식품 홈쇼핑 편성 수집기
//   node collector/src/index.js            → 수집 + 변경 감지 후 data/ 갱신
//   node collector/src/index.js --dry-run  → 저장하지 않고 결과만 출력
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANNELS, PAST_DAYS, FUTURE_DAYS, CHANGE_KEEP_DAYS } from './config.js';
import { classify, RULES } from './classify.js';
import * as gongyoung from './adapters/gongyoung.js';
import { loadImports } from './adapters/imports.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = path.join(ROOT, 'data');
const DAYS = path.join(DATA, 'days');
const DRY = process.argv.includes('--dry-run');

// 자동 수집 어댑터 (robots.txt가 허용하는 채널만 등록)
const AUTO_ADAPTERS = [gongyoung];
const CAT_IDS = new Set([...RULES.map((r) => r[0]), 'etc']);

const KST = 9 * 3600e3;
const nowIso = () => new Date().toISOString();
const kstToday = () => new Date(Date.now() + KST).toISOString().slice(0, 10);
const shiftDate = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const compact = (ymd) => ymd.replaceAll('-', '');
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const won = (v) => (v ? `${Number(v).toLocaleString('ko-KR')}원` : '-');
const absStart = (it) => Date.parse(it.day + 'T00:00:00+09:00') + it.start * 6e4;
const productKey = (it) => `${it.ch}|${it.productId || it.title.replace(/\[.*?\]|\(.*?\)|\s|_R$/g, '')}`;

/** 방송일 기준: 06:00 이전 방송은 전날 편성으로 본다 */
function placeInDay(startIso, endIso) {
  const s = Date.parse(startIso + ':00Z'), e = Date.parse(endIso + ':00Z');
  const day = new Date(s - 6 * 3600e3).toISOString().slice(0, 10);
  const dayStart = Date.parse(day + 'T00:00:00Z');
  return { day, start: Math.round((s - dayStart) / 6e4), end: Math.round((e - dayStart) / 6e4) };
}

function normalize(raw, source) {
  const forced = raw.forcedCat && CAT_IDS.has(raw.forcedCat) ? raw.forcedCat : null;
  const cat = forced || classify(raw.title, raw.sourceCategory)
    || raw.titles.map((t) => classify(t, raw.sourceCategory)).find(Boolean);
  if (!cat) return null; // 건강식품 아님
  const { day, start, end } = placeInDay(raw.start, raw.end);
  if (!(end > start)) return null;
  return {
    id: `${day}-${raw.ch}-${String(start).padStart(4, '0')}`,
    ch: raw.ch, day, start, end, title: raw.title, brand: raw.brand || '', cat,
    price: raw.price || 0, orig: raw.orig || raw.price || 0,
    discount: raw.orig > raw.price && raw.price ? Math.round((1 - raw.price / raw.orig) * 100) : 0,
    sales: raw.sales ?? null, url: raw.url || '', img: raw.img || '', program: raw.program || '',
    rerun: !!raw.rerun, productId: raw.productId || '', source,
  };
}

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

async function main() {
  const today = kstToday();
  const stamp = nowIso();
  const fetchDates = [];
  for (let i = -PAST_DAYS; i <= FUTURE_DAYS; i++) fetchDates.push(shiftDate(today, i));

  const prev = await readJson(path.join(DATA, 'manifest.json'), { sources: [], known: [] });
  const prevSrc = Object.fromEntries((prev.sources || []).map((s) => [s.ch, s]));
  const known = new Set(prev.known || []); // `${source}|${ch}|${day}`: 이전에 수집한 적 있는 범위
  const sources = [];
  const fresh = [];
  const refreshed = new Set(); // `${source}|${기준일}` 이번에 다시 받은 범위
  const failedSources = new Set();
  let hadError = false;

  // 1) 자동 수집
  for (const ad of AUTO_ADAPTERS) {
    const src = `auto-${ad.channel}`;
    let count = 0; const errors = [];
    for (const d of fetchDates) {
      try {
        const shows = await ad.fetchDay(compact(d));
        refreshed.add(`${src}|${d}`);
        for (const raw of shows) { const it = normalize(raw, src); if (it) { fresh.push(it); count++; } }
      } catch (e) { errors.push(`${d}: ${e.message}`); }
    }
    if (errors.length) hadError = true;
    const allFailed = errors.length === fetchDates.length;
    if (allFailed) failedSources.add(src);
    sources.push({
      ch: ad.channel, name: CHANNELS[ad.channel], method: 'auto',
      status: allFailed ? 'error' : errors.length ? 'partial' : 'ok',
      lastRun: stamp, lastSuccess: allFailed ? prevSrc[ad.channel]?.lastSuccess || null : stamp,
      healthCount: count, errors: errors.slice(0, 5),
    });
    console.log(`[${ad.channel}] 건강식품 방송 ${count}건, 오류 ${errors.length}건`);
  }

  // 2) 파일 입력 (imports/*.csv, *.xlsx)
  const imp = await loadImports(path.join(ROOT, 'imports'));
  const impByCh = {};
  for (const raw of imp.items) {
    const it = normalize(raw, 'import');
    if (it) { fresh.push(it); impByCh[it.ch] = (impByCh[it.ch] || 0) + 1; }
  }
  for (const ch of Object.keys(CHANNELS)) {
    if (sources.some((s) => s.ch === ch)) continue;
    sources.push({ ch, name: CHANNELS[ch], method: 'import', status: impByCh[ch] ? 'ok' : 'none', healthCount: impByCh[ch] || 0, lastRun: stamp, lastSuccess: impByCh[ch] ? stamp : null });
  }
  if (imp.errors.length) console.warn('파일 입력 경고:\n  ' + imp.errors.join('\n  '));
  console.log(`[import] 파일 ${imp.files.length}개, 건강식품 방송 ${Object.values(impByCh).reduce((a, b) => a + b, 0)}건`);

  if (DRY) { console.log(JSON.stringify(fresh.slice(0, 5), null, 2)); return; }

  // 3) 방송일 파일과 비교·병합
  await mkdir(DAYS, { recursive: true });
  const existingFiles = (await readdir(DAYS)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
  const touchedDays = new Set([...existingFiles.map((f) => f.slice(0, 10)), ...fresh.map((i) => i.day)]);
  // 방송일 X의 06~24시 방송은 기준일 X, 24시 이후(새벽) 방송은 기준일 X+1에서 온다
  const isRefreshed = (it) => (it.source === 'import' && !imp.errors.some((e) => /읽기 실패/.test(e)))
    || refreshed.has(`${it.source}|${it.start >= 1440 ? shiftDate(it.day, 1) : it.day}`);

  const now = Date.now();
  const allDays = {};
  const added = [], removed = [], priced = [];
  for (const day of [...touchedDays].sort()) {
    const old = (await readJson(path.join(DAYS, `${day}.json`), { items: [] })).items || [];
    const out = old.filter((it) => !isRefreshed(it));
    const oldIn = old.filter(isRefreshed);
    const neu = fresh.filter((i) => i.day === day);
    const groups = new Set([...oldIn, ...neu].map((i) => `${i.source}|${i.ch}`));
    for (const g of groups) {
      const o = oldIn.filter((i) => `${i.source}|${i.ch}` === g);
      const n = neu.filter((i) => `${i.source}|${i.ch}` === g);
      const isKnown = known.has(`${g}|${day}`);
      // 결과가 비정상적으로 비었으면(일시 장애 등) 기존 편성을 유지하고 판정 생략
      if (!n.length && o.length >= 3) { out.push(...o); console.warn(`  ! ${g} ${day}: 결과 0건(기존 ${o.length}건) → 유지`); continue; }
      const oMap = new Map(o.map((i) => [i.id, i])), nMap = new Map(n.map((i) => [i.id, i]));
      for (const it of n) {
        const before = oMap.get(it.id);
        it.firstSeen = before?.firstSeen || stamp;
        if (before && isKnown && (before.price || 0) !== (it.price || 0)) priced.push({ before, it });
        if (!before && isKnown) added.push(it);
        out.push(it);
      }
      for (const it of o) {
        if (nMap.has(it.id)) continue;
        if (absStart(it) <= now) { out.push(it); continue; } // 지난 방송은 편성표에서 빠져도 이력 보존
        if (isKnown) removed.push(it);
      }
    }
    allDays[day] = out;
  }

  // 4) 변경 이력 기록 (같은 상품이 사라지고 새로 생기면 시간변경)
  const changes = [];
  const rec = (type, it, detail) => changes.push({ ts: stamp, type, id: it.id, ch: it.ch, day: it.day, start: it.start, end: it.end, title: it.title, detail });
  const remByProd = new Map();
  for (const it of removed) { const k = productKey(it); if (!remByProd.has(k)) remByProd.set(k, []); remByProd.get(k).push(it); }
  for (const it of added) {
    const o = remByProd.get(productKey(it))?.shift();
    if (o) {
      removed.splice(removed.indexOf(o), 1);
      const dayTxt = o.day !== it.day ? `${o.day.slice(5)} ` : '';
      rec('시간변경', it, `${dayTxt}${hm(o.start)}~${hm(o.end)} → ${o.day !== it.day ? it.day.slice(5) + ' ' : ''}${hm(it.start)}~${hm(it.end)}`);
    } else rec('신규편성', it, `${hm(it.start)}~${hm(it.end)} ${won(it.price)}`);
  }
  for (const it of removed) rec('편성취소', it, `${hm(it.start)}~${hm(it.end)} 방송이 편성표에서 사라짐`);
  for (const { before, it } of priced) rec('가격변경', it, `${won(before.price)} → ${won(it.price)}`);

  const prevChanges = (await readJson(path.join(DATA, 'changes.json'), { items: [] })).items || [];
  const cutoff = Date.now() - CHANGE_KEEP_DAYS * 864e5;
  const allChanges = [...changes, ...prevChanges].filter((c) => Date.parse(c.ts) >= cutoff).slice(0, 1000);
  console.log(`변경 감지: 신규 ${changes.filter((c) => c.type === '신규편성').length}, 취소 ${changes.filter((c) => c.type === '편성취소').length}, 시간변경 ${changes.filter((c) => c.type === '시간변경').length}, 가격변경 ${changes.filter((c) => c.type === '가격변경').length}`);

  // 5) 수집한 범위를 '알고 있는 범위'로 기록 (다음 실행부터 변경 판정)
  for (const key of refreshed) {
    const [src, d] = key.split('|');
    if (failedSources.has(src)) continue;
    const ch = src.replace(/^auto-/, '');
    known.add(`${src}|${ch}|${d}`);
  }
  for (const it of fresh) if (it.source === 'import') known.add(`import|${it.ch}|${it.day}`);
  const keepFrom = shiftDate(today, -120);
  const knownList = [...known].filter((k) => k.slice(-10) >= keepFrom).sort();

  // 6) 신규 론칭 판정: 수집 이력에서 처음 등장한 상품 (이력 7일 이상 쌓인 뒤부터)
  const seen = new Set();
  const days = Object.keys(allDays).filter((d) => allDays[d].length).sort();
  days.forEach((day, idx) => {
    allDays[day].sort((a, b) => a.start - b.start || a.ch.localeCompare(b.ch));
    for (const it of allDays[day]) {
      const k = productKey(it);
      it.isNew = idx >= 7 && !seen.has(k);
      seen.add(k);
    }
  });

  for (const day of Object.keys(allDays)) {
    await writeFile(path.join(DAYS, `${day}.json`), JSON.stringify({ day, items: allDays[day] }) + '\n');
  }
  await writeFile(path.join(DATA, 'changes.json'), JSON.stringify({ updatedAt: stamp, items: allChanges }) + '\n');
  await writeFile(path.join(DATA, 'manifest.json'), JSON.stringify({
    updatedAt: stamp,
    timezone: 'Asia/Seoul',
    days: days.slice(-120),
    hasSales: Object.values(allDays).some((l) => l.some((i) => i.sales != null)),
    sources,
    importWarnings: imp.errors.slice(0, 50),
    known: knownList,
  }, null, 1) + '\n');
  console.log(`저장 완료: 방송일 ${days.length}개, 최신 ${days.at(-1) || '-'}`);
  if (hadError) process.exitCode = 1; // Actions에서 실패 알림을 받도록
}

main().catch((e) => { console.error(e); process.exit(1); });

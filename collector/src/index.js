// 건강식품 홈쇼핑 편성 수집기
//   node collector/src/index.js            → 수집 후 data/ 갱신
//   node collector/src/index.js --dry-run  → 저장하지 않고 결과만 출력
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANNELS, PAST_DAYS, FUTURE_DAYS } from './config.js';
import { classify, RULES } from './classify.js';
import * as gongyoung from './adapters/gongyoung.js';
import { loadCsvImports } from './adapters/csv.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = path.join(ROOT, 'data');
const DAYS = path.join(DATA, 'days');
const DRY = process.argv.includes('--dry-run');

// 자동 수집 어댑터 (robots.txt가 허용하는 채널만 등록)
const AUTO_ADAPTERS = [gongyoung];
const CAT_IDS = new Set([...RULES.map((r) => r[0]), 'etc']);

const KST = 9 * 3600e3;
const kstToday = () => new Date(Date.now() + KST).toISOString().slice(0, 10);
const shiftDate = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const compact = (ymd) => ymd.replaceAll('-', '');

/** 방송일 기준: 06:00 이전 방송은 전날 편성으로 본다 */
function placeInDay(startIso, endIso) {
  const s = Date.parse(startIso + ':00Z'), e = Date.parse(endIso + ':00Z');
  const day = new Date(s - 6 * 3600e3).toISOString().slice(0, 10);
  const dayStart = Date.parse(day + 'T00:00:00Z');
  return { day, start: Math.round((s - dayStart) / 6e4), end: Math.round((e - dayStart) / 6e4) };
}

function normalize(raw, source) {
  const forced = raw.forcedCat && CAT_IDS.has(raw.forcedCat) ? raw.forcedCat : null;
  const cat = forced || classify(raw.title, raw.sourceCategory) || raw.titles.map((t) => classify(t, raw.sourceCategory)).find(Boolean);
  if (!cat) return null; // 건강식품 아님
  const { day, start, end } = placeInDay(raw.start, raw.end);
  if (!(end > start)) return null;
  const hhmm = String(start).padStart(4, '0');
  return {
    id: `${day}-${raw.ch}-${hhmm}`,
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
  const fetchDates = [];
  for (let i = -PAST_DAYS; i <= FUTURE_DAYS; i++) fetchDates.push(shiftDate(today, i));

  const prevManifest = await readJson(path.join(DATA, 'manifest.json'), { sources: [] });
  const prevSrc = Object.fromEntries((prevManifest.sources || []).map((s) => [s.ch, s]));
  const sources = [];
  const fresh = [];            // 새로 수집한 정규화 레코드
  const refreshed = new Set(); // `${source}|${day}` 이번에 다시 받은 범위
  let hadError = false;

  // 1) 자동 수집
  for (const ad of AUTO_ADAPTERS) {
    let count = 0, errors = [];
    for (const d of fetchDates) {
      try {
        const shows = await ad.fetchDay(compact(d));
        // 공영쇼핑 기준일 d의 방송은 방송일 d 또는 d-1(새벽 편성)에 걸친다
        refreshed.add(`auto-${ad.channel}|${d}`);
        for (const raw of shows) {
          const it = normalize(raw, `auto-${ad.channel}`);
          if (it) { fresh.push(it); count++; }
        }
      } catch (e) { errors.push(`${d}: ${e.message}`); }
    }
    if (errors.length) hadError = true;
    sources.push({
      ch: ad.channel, name: CHANNELS[ad.channel], method: 'auto',
      status: errors.length === fetchDates.length ? 'error' : errors.length ? 'partial' : 'ok',
      lastRun: new Date().toISOString(),
      lastSuccess: errors.length === fetchDates.length ? prevSrc[ad.channel]?.lastSuccess || null : new Date().toISOString(),
      healthCount: count, errors: errors.slice(0, 5),
    });
    console.log(`[${ad.channel}] 건강식품 방송 ${count}건, 오류 ${errors.length}건`);
  }

  // 2) CSV 입력
  const csv = await loadCsvImports(path.join(ROOT, 'imports'));
  const csvByCh = {};
  for (const raw of csv.items) {
    const it = normalize(raw, 'csv');
    if (it) { fresh.push(it); (csvByCh[it.ch] ??= 0); csvByCh[it.ch]++; }
  }
  for (const ch of Object.keys(CHANNELS)) {
    if (sources.some((s) => s.ch === ch)) continue;
    sources.push({ ch, name: CHANNELS[ch], method: 'csv', status: csvByCh[ch] ? 'ok' : 'none', healthCount: csvByCh[ch] || 0, lastRun: new Date().toISOString() });
  }
  if (csv.errors.length) { console.warn('CSV 오류:\n  ' + csv.errors.join('\n  ')); }
  console.log(`[csv] 파일 ${csv.files?.length || 0}개, 건강식품 방송 ${Object.values(csvByCh).reduce((a, b) => a + b, 0)}건`);

  if (DRY) { console.log(JSON.stringify(fresh.slice(0, 5), null, 2)); return; }

  // 3) 방송일 파일에 병합 (이번에 다시 받은 범위만 교체, 과거 이력은 보존)
  await mkdir(DAYS, { recursive: true });
  const existingFiles = (await readdir(DAYS)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
  const touchedDays = new Set([...existingFiles.map((f) => f.slice(0, 10)), ...fresh.map((i) => i.day)]);
  // 방송일 X의 06:00~24:00 방송은 기준일 X에서, 24:00 이후(새벽) 방송은 기준일 X+1에서 온다
  const isRefreshed = (it) => it.source === 'csv'
    || refreshed.has(`${it.source}|${it.start >= 1440 ? shiftDate(it.day, 1) : it.day}`);

  const allDays = {};
  for (const day of [...touchedDays].sort()) {
    const old = (await readJson(path.join(DAYS, `${day}.json`), { items: [] })).items || [];
    const kept = old.filter((it) => !isRefreshed(it));
    const merged = new Map([...kept, ...fresh.filter((i) => i.day === day)].map((i) => [i.id, i]));
    allDays[day] = [...merged.values()].sort((a, b) => a.start - b.start || a.ch.localeCompare(b.ch));
  }

  // 4) 신규 론칭 판정: 수집 이력에서 처음 등장한 상품 (이력 7일 이상 쌓인 뒤부터)
  const seen = new Set();
  const days = Object.keys(allDays).filter((d) => allDays[d].length).sort();
  days.forEach((day, idx) => {
    for (const it of allDays[day]) {
      const key = it.ch + '|' + (it.productId || it.title.replace(/\s|\[.*?\]/g, ''));
      it.isNew = idx >= 7 && !seen.has(key);
      seen.add(key);
    }
  });

  for (const day of Object.keys(allDays)) {
    await writeFile(path.join(DAYS, `${day}.json`), JSON.stringify({ day, items: allDays[day] }) + '\n');
  }
  const manifest = {
    updatedAt: new Date().toISOString(),
    timezone: 'Asia/Seoul',
    days: days.slice(-120),
    hasSales: Object.values(allDays).some((l) => l.some((i) => i.sales != null)),
    sources,
  };
  await writeFile(path.join(DATA, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`저장 완료: 방송일 ${days.length}개, 최신 ${days.at(-1) || '-'}`);
  if (hadError) process.exitCode = 1; // Actions에서 실패 알림을 받도록
}

main().catch((e) => { console.error(e); process.exit(1); });

// imports/ 폴더의 CSV·엑셀(.xlsx) 파일을 방송 레코드로 변환
// - 자동 수집이 허용되지 않은 채널, 제휴·직접 정리한 편성 데이터용
// - 파일명이 '_'로 시작하면 건너뜁니다 (예: _template.csv)
// - 영문 열 이름(channel, date ...)과 한글 열 이름(채널, 방송일 ...) 모두 인식
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { channelId } from '../config.js';
import { readXlsx } from '../xlsx.js';

const COLUMNS = {
  channel: ['channel', '채널', '채널명', '방송사'],
  date: ['date', '방송일', '방송일자', '날짜', '일자'],
  start: ['start', '시작', '시작시간', '시작시각', '방송시작'],
  end: ['end', '종료', '종료시간', '종료시각', '방송종료'],
  minutes: ['minutes', '방송(분)', '방송시간(분)', '방송분', '분'],
  title: ['title', '상품명', '상품', '방송상품', '대표상품'],
  brand: ['brand', '브랜드'],
  price: ['price', 'sale_price', '판매가', '방송가', '판매가격'],
  orig: ['orig_price', '정상가', '정가', '소비자가'],
  category: ['category'],
  cat1: ['대분류'], cat2: ['중분류'], cat3: ['소분류', '세부분류', '세부 분류'],
  url: ['url', '상품링크', '링크', '상품url'],
  img: ['image', 'img', '이미지', '이미지url'],
  rerun: ['rerun', '재방송', '재방'],
  sales: ['sales', '매출', '추정매출', '추정매출(억)', '매출(억)'],
};
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s/g, '');

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += c;
  }
  row.push(cell); rows.push(row);
  return rows;
}

const pad = (n) => String(n).padStart(2, '0');
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** 엑셀 날짜 숫자, '2026-12-01', '2026.12.01', '20261201', '12/01/2026' → 'YYYY-MM-DD' */
function toDate(v) {
  if (typeof v === 'number' && v > 20000) return new Date(EXCEL_EPOCH + Math.floor(v) * 864e5).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
/** 엑셀 시간(하루의 비율), '8:30', '08:30:00', '25:10', '0830' → 자정 기준 분 */
function toMinutes(v) {
  if (typeof v === 'number') {
    const frac = v >= 1 ? v - Math.floor(v) : v;
    return Math.round(frac * 1440);
  }
  const s = String(v ?? '').trim();
  const m = s.match(/(\d{1,2}):?(\d{2})(?::\d{2})?$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
const num = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0);
const isoAt = (ymd, minutes) => {
  const t = new Date(Date.parse(ymd + 'T00:00:00Z') + minutes * 6e4);
  return `${t.toISOString().slice(0, 10)}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
};

function rowsToItems(rows, file, errors) {
  // 첫 10행 안에서 열 이름 행을 찾는다 (제목·안내 행이 위에 있어도 동작)
  let hi = rows.findIndex((r, i) => i < 10 && r.some((c) => COLUMNS.title.includes(norm(c))) && r.some((c) => COLUMNS.channel.includes(norm(c))));
  if (hi < 0) { errors.push(`${file}: '채널(channel)'과 '상품명(title)' 열을 찾지 못했습니다`); return []; }
  const head = rows[hi].map(norm);
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, names]) => [k, head.findIndex((h) => names.includes(h))]));
  const get = (r, k) => (col[k] >= 0 ? r[col[k]] : '');
  const items = [];
  rows.slice(hi + 1).forEach((r, i) => {
    if (!r.some((c) => String(c ?? '').trim() !== '')) return;
    const line = `${file} ${hi + i + 2}행`;
    const ch = channelId(get(r, 'channel'));
    const date = toDate(get(r, 'date'));
    const title = String(get(r, 'title') ?? '').trim();
    let s = toMinutes(get(r, 'start')), e = toMinutes(get(r, 'end'));
    const mins = num(get(r, 'minutes'));
    if (s != null && (e == null || col.end < 0) && mins) e = s + mins;
    if (!ch) { errors.push(`${line}: 알 수 없는 채널 '${get(r, 'channel')}'`); return; }
    if (!date || s == null || e == null || !title) { errors.push(`${line}: 방송일/시작/종료/상품명 확인 필요`); return; }
    if (e <= s) e += 1440; // 자정을 넘는 방송
    const price = num(get(r, 'price')), orig = num(get(r, 'orig'));
    const sales = String(get(r, 'sales') ?? '').trim();
    items.push({
      sourceId: `import-${ch}-${date}-${s}`,
      ch, start: isoAt(date, s), end: isoAt(date, e), title, titles: [title, String(get(r, 'cat3') ?? '')].filter(Boolean),
      brand: String(get(r, 'brand') ?? '').trim(),
      price: price || orig, orig: Math.max(price, orig),
      program: '', sourceCategory: [get(r, 'cat1'), get(r, 'cat2'), get(r, 'cat3')].filter(Boolean).join(' '),
      forcedCat: String(get(r, 'category') ?? '').trim(),
      productId: '', url: String(get(r, 'url') ?? '').trim(), img: String(get(r, 'img') ?? '').trim(),
      rerun: /^(y|yes|1|true|재방|재방송|o)$/i.test(String(get(r, 'rerun') ?? '').trim()),
      sales: sales ? num(sales) : null, // 억원 (계약 데이터가 있을 때만)
    });
  });
  return items;
}

export async function loadImports(dir) {
  let files = [];
  try {
    files = (await readdir(dir)).filter((f) => /\.(csv|xlsx)$/i.test(f) && !f.startsWith('_') && !f.startsWith('~$')).sort();
  } catch { return { items: [], errors: [], files: [] }; }
  const items = [], errors = [];
  for (const f of files) {
    try {
      const buf = await readFile(path.join(dir, f));
      const rows = /\.xlsx$/i.test(f) ? readXlsx(buf) : parseCsv(buf.toString('utf8'));
      items.push(...rowsToItems(rows, f, errors));
    } catch (e) { errors.push(`${f}: 읽기 실패 (${e.message})`); }
  }
  return { items, errors, files };
}

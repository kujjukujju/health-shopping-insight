// imports/*.csv 파일을 읽어 방송 레코드로 변환 (자동 수집이 허용되지 않은 채널용)
// 파일명이 '_'로 시작하면 건너뜁니다 (예: _template.csv).
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { CHANNELS } from '../config.js';

const NAME_TO_ID = Object.fromEntries(Object.entries(CHANNELS).map(([id, name]) => [name.replace(/\s/g, ''), id]));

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
      row.push(cell); cell = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

const num = (v) => Number(String(v || '').replace(/[^\d.]/g, '')) || 0;
const pad = (v) => String(v).padStart(2, '0');

function toIso(date, time) {
  const d = String(date).trim().replace(/[./]/g, '-');
  const m = String(time).trim().match(/^(\d{1,2}):?(\d{2})$/);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !m) return null;
  let h = Number(m[1]);
  let base = new Date(`${d}T00:00:00Z`);
  if (h >= 24) { h -= 24; base = new Date(base.getTime() + 864e5); } // 25:30 같은 표기 지원
  return `${base.toISOString().slice(0, 10)}T${pad(h)}:${m[2]}`;
}

export async function loadCsvImports(dir) {
  let files = [];
  try { files = (await readdir(dir)).filter((f) => f.endsWith('.csv') && !f.startsWith('_')); } catch { return { items: [], errors: [] }; }
  const items = [], errors = [];
  for (const f of files) {
    const rows = parseCsv(await readFile(path.join(dir, f), 'utf8'));
    const head = rows.shift()?.map((h) => h.trim().toLowerCase()) || [];
    const col = (r, k) => r[head.indexOf(k)] ?? '';
    rows.forEach((r, i) => {
      const chRaw = col(r, 'channel').trim();
      const ch = CHANNELS[chRaw] ? chRaw : NAME_TO_ID[chRaw.replace(/\s/g, '')];
      const start = toIso(col(r, 'date'), col(r, 'start'));
      let end = toIso(col(r, 'date'), col(r, 'end'));
      if (start && end && end <= start) end = toIso(new Date(new Date(col(r, 'date') + 'T00:00:00Z').getTime() + 864e5).toISOString().slice(0, 10), col(r, 'end'));
      const title = col(r, 'title').trim();
      if (!ch || !start || !end || !title) { errors.push(`${f} ${i + 2}행: channel/date/start/end/title 확인 필요`); return; }
      const price = num(col(r, 'price'));
      items.push({
        sourceId: `csv-${ch}-${start}`,
        ch, start, end, title, titles: [title],
        brand: col(r, 'brand').trim(),
        price, orig: Math.max(price, num(col(r, 'orig_price'))),
        program: '', sourceCategory: col(r, 'category').trim(),
        forcedCat: col(r, 'category').trim(),
        productId: '', url: col(r, 'url').trim(), img: '',
        rerun: /^(y|yes|1|재방)$/i.test(col(r, 'rerun').trim()),
        sales: col(r, 'sales') ? num(col(r, 'sales')) : null, // 억원 (계약 데이터가 있을 때만)
      });
    });
  }
  return { items, errors, files };
}

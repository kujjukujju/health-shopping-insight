// robots.txt를 확인한 뒤에만 요청하는 HTTP 도우미
import { USER_AGENT, BOT_TOKEN, REQUEST_GAP_MS } from './config.js';

const robotsCache = new Map();
const lastHit = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseRobots(text) {
  const groups = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === 'user-agent') {
      if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase());
    } else if (cur && (k === 'allow' || k === 'disallow')) {
      cur.rules.push({ allow: k === 'allow', path: v });
    }
  }
  return groups;
}

function ruleMatches(rulePath, path) {
  if (!rulePath) return false;
  const anchored = rulePath.endsWith('$');
  const pat = rulePath.replace(/\$$/, '').split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp('^' + pat + (anchored ? '$' : '')).test(path);
}

/** robots.txt 기준으로 이 URL 수집이 허용되는지 */
export async function isAllowed(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let groups = [];
    try {
      const res = await fetch(u.origin + '/robots.txt', { headers: { 'User-Agent': USER_AGENT } });
      if (res.ok) groups = parseRobots(await res.text());
      else if (res.status >= 500) groups = null; // 서버 오류: 보수적으로 차단
    } catch { groups = null; }
    robotsCache.set(u.origin, groups);
  }
  const groups = robotsCache.get(u.origin);
  if (groups === null) return false;
  const token = BOT_TOKEN.toLowerCase();
  const group = groups.find((g) => g.agents.some((a) => a !== '*' && token.includes(a)))
    || groups.find((g) => g.agents.includes('*'));
  if (!group) return true;
  const path = u.pathname + u.search;
  let best = null;
  for (const r of group.rules) {
    if (ruleMatches(r.path, path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

/** robots 확인 + 사이트별 요청 간격을 지키는 fetch */
export async function politeFetch(url, opts = {}) {
  if (!(await isAllowed(url))) throw new Error(`robots.txt에서 수집이 허용되지 않은 URL: ${url}`);
  const origin = new URL(url).origin;
  const wait = (lastHit.get(origin) || 0) + REQUEST_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(origin, Date.now());
  const res = await fetch(url, { ...opts, headers: { 'User-Agent': USER_AGENT, ...(opts.headers || {}) } });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res;
}

#!/usr/bin/env node
// kb.mjs — Markdown Knowledge Tree CLI. Zero dependencies, Node >= 18.
// Kho tri thức dạng cây thư mục .md + anchor <!-- @kb ... --> + registry JSON (cache, sinh lại được).
// Chạy `node kb.mjs help` để xem lệnh.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const SELF_DIR = path.dirname(SELF);
const RESERVED = new Set(['_meta', '_sources', '_tools', '_backups']);
const LEAF_LVL = 99; // preamble: kết thúc ở anchor kế tiếp bất kỳ. tail dùng lvl=0: đóng mọi mục trước nó
const ANCHOR_RE = /^<!-- @kb (.+?) -->\s*$/;
const BREAK_RE = /^<!-- @kb-break -->\s*$/;
const FIELD_RE = /^\s*-\s+\*\*(.+?)\*\*\s*:\s?(.*)$/;
const PROBE_STRIP = /^\s*(?:>\s*)?(?:#{1,6}\s+)?(?:[*_]{1,3})?\s*/;
const UPDATES_HEADING = '## Cập nhật bổ sung (append-only — KHÔNG sửa nội dung phía trên)';

// ───────────────────────── utils
const out = (s = '') => process.stdout.write(s + '\n');
const warn = (s) => process.stderr.write('⚠ ' + s + '\n');
function die(s) { process.stderr.write('✖ ' + s + '\n'); process.exit(1); }
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const slug = (s, max = 60) => (fold(String(s).replace(/đ/g, 'dd').replace(/Đ/g, 'DD')).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '')) || 'x';
const rd = (f) => fs.readFileSync(f, 'utf8');
const wr = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const exists = (f) => fs.existsSync(f);
const toLines = (s) => s.replace(/\r\n?/g, '\n').normalize('NFC').split('\n');
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const rel = (root, f) => path.relative(root, f).split(path.sep).join('/');

function romanToInt(s) {
  const m = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 }; s = String(s).toLowerCase();
  if (!/^[ivxlcdm]+$/.test(s)) return null;
  let t = 0; for (let i = 0; i < s.length; i++) { const a = m[s[i]], b = m[s[i + 1]] || 0; t += a < b ? -a : a; } return t;
}
function nowISO(tz) {
  let off = -new Date().getTimezoneOffset();
  if (tz) { const m = String(tz).match(/^([+-])(\d{2}):?(\d{2})$/); if (m) off = (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]); }
  const local = new Date(Date.now() + off * 60000);
  const p = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return local.toISOString().slice(0, 16) + (off >= 0 ? '+' : '-') + p(off / 60) + ':' + p(off % 60);
}
const day = (iso) => (iso || '').slice(0, 10);
function cleanTitle(s) { return String(s).replace(/<!--.*?-->/g, '').replace(/^\s*(?:>\s*)?#{0,6}\s*/, '').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160); }
function nextNonEmpty(lines, i) { for (let j = i + 1; j < lines.length; j++) if (lines[j].trim()) return j; return -1; }

function parseArgs(argv) {
  const pos = []; const o = { where: [], set: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      let k, v; const eq = a.indexOf('=');
      if (eq > 0) { k = a.slice(2, eq); v = a.slice(eq + 1); }
      else { k = a.slice(2); const n = argv[i + 1]; if (n !== undefined && !n.startsWith('--')) { v = n; i++; } else v = true; }
      k = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (k === 'where' || k === 'set') o[k].push(v); else o[k] = v;
    } else pos.push(a);
  }
  return { pos, o };
}

// ───────────────────────── front matter (_doc.md, _group.md)
function readFM(file) {
  if (!exists(file)) return {};
  const t = rd(file); const m = t.match(/^---\n([\s\S]*?)\n---/); if (!m) return { __body: t };
  const o = {};
  for (const line of m[1].split('\n')) {
    const mm = line.match(/^([\w-]+):\s*(.*)$/); if (!mm) continue;
    let v = mm[2].trim();
    if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    else if (/^".*"$/.test(v)) { try { v = JSON.parse(v); } catch { v = v.slice(1, -1); } }
    o[mm[1]] = v;
  }
  o.__body = t.slice(m[0].length).trim();
  return o;
}
function writeFM(obj, body = '') {
  const L = ['---'];
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('__') || v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (Array.isArray(v)) L.push(`${k}: [${v.join(', ')}]`);
    else { const s = String(v); L.push(`${k}: ${/[:#"\[\]]/.test(s) ? JSON.stringify(s) : s}`); }
  }
  L.push('---', '');
  if (body) L.push(body, '');
  return L.join('\n');
}

// ───────────────────────── anchors
function parseAttrs(s) {
  const o = {}; const re = /([\w-]+)=(?:"((?:[^"\\]|\\.)*)"|(\S+))/g; let m;
  while ((m = re.exec(s))) o[m[1]] = m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[3];
  return o;
}
const ATTR_ORDER = ['id', 'type', 'lvl', 'v', 'at', 'eff', 'status', 'patch', 'parent', 'title', 'sl', 'src', 'note'];
function anchorLine(a) {
  const keys = [...ATTR_ORDER.filter((k) => k in a), ...Object.keys(a).filter((k) => !ATTR_ORDER.includes(k))];
  const parts = [];
  for (const k of keys) {
    let v = a[k]; if (v === undefined || v === null || v === '' || v === false) continue;
    v = String(v).replace(/-->/g, '–>').replace(/\s*\n\s*/g, ' ');
    parts.push(/[\s"\\]/.test(v) ? `${k}="${v.replace(/[\\"]/g, '\\$&')}"` : `${k}=${v}`);
  }
  return `<!-- @kb ${parts.join(' ')} -->`;
}
const isAnchor = (l) => ANCHOR_RE.test(l);
const getAnchor = (l) => { const m = l.match(ANCHOR_RE); return m ? parseAttrs(m[1]) : null; };

// ───────────────────────── root, config, profiles
function resolveRoot(o) {
  if (o.root) return path.resolve(o.root);
  if (process.env.KB_ROOT) return path.resolve(process.env.KB_ROOT);
  if (path.basename(SELF_DIR) === '_tools') return path.dirname(SELF_DIR);
  return path.resolve('knowledge');
}
function loadCfg(root) {
  let c = {}; try { c = JSON.parse(rd(path.join(root, '_meta', 'config.json'))); } catch { }
  return { title: 'Kho tri thức', splitLines: 800, tz: '+07:00', outlineMax: 400, readMax: 400, keepEmptyCells: false, ...c };
}
function loadProfiles(root) {
  const dirs = [path.join(SELF_DIR, 'profiles')]; if (root) dirs.push(path.join(root, '_meta', 'profiles'));
  const map = {};
  for (const d of dirs) {
    if (!exists(d)) continue;
    for (const f of fs.readdirSync(d).sort()) if (f.endsWith('.json')) {
      try { const p = JSON.parse(rd(path.join(d, f))); p.__file = path.join(d, f); map[p.name] = p; }
      catch (e) { warn(`Profile lỗi ${f}: ${e.message}`); }
    }
  }
  for (const p of Object.values(map)) {
    (p.levels || []).forEach((l, i) => { l.index = i; l.re = new RegExp(l.pattern, l.flags || 'iu'); });
    (p.detect || []).forEach((d) => { d.re = new RegExp(d.pattern, d.flags || 'iu'); });
    p.tailRe = (p.tail || []).map((t) => new RegExp(t, 'iu'));
  }
  return map;
}

// ───────────────────────── detection
function splitRow(l) { return l.trim().replace(/^\|/, '').replace(/\|\s*$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')); }
function findTables(lines) {
  const T = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (/^\s*\|.*\|\s*$/.test(lines[i]) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const hdr = splitRow(lines[i]); const rows = []; let j = i + 2;
      while (j < lines.length && /^\s*\|/.test(lines[j])) { rows.push({ cells: splitRow(lines[j]), line: j }); j++; }
      let cap = ''; for (let k = i - 1; k >= 0 && k >= i - 4; k--) { if (lines[k].trim()) { cap = cleanTitle(lines[k]); break; } }
      T.push({ start: i, end: j - 1, hdr, rows, cap }); i = j - 1;
    }
  }
  return T;
}
const colIdx = (hdr, pats = []) => { for (const p of pats) { const re = new RegExp(p); const i = hdr.findIndex((h) => re.test(fold(h).trim())); if (i >= 0) return i; } return -1; };

function detectProfile(lines, profiles) {
  const scores = [];
  const tables = findTables(lines);
  const probes = lines.map((l) => l.replace(PROBE_STRIP, ''));
  for (const p of Object.values(profiles)) {
    let s = p.baseScore || 0;
    if (p.mode === 'table') {
      for (const t of tables) {
        const H = t.hdr.map((h) => fold(h));
        const kw = (p.headerKeywords || []).filter((k) => H.some((h) => h.includes(k))).length;
        s += kw * 3 + (colIdx(t.hdr, p.idColumns) >= 0 ? 2 : 0) + (kw ? Math.min(t.rows.length, 20) * 0.2 : 0);
      }
    } else {
      for (let i = 0; i < lines.length; i++) for (const d of p.detect || []) if ((d.raw ? lines[i] : probes[i]).match(d.re)) s += d.weight || 1;
    }
    scores.push({ name: p.name, score: Math.round(s * 10) / 10 });
  }
  scores.sort((a, b) => b.score - a.score);
  return scores;
}
const DOC_TYPES = ['LUẬT', 'BỘ LUẬT', 'NGHỊ ĐỊNH', 'THÔNG TƯ LIÊN TỊCH', 'THÔNG TƯ', 'NGHỊ QUYẾT', 'QUYẾT ĐỊNH', 'CHỈ THỊ', 'QUY CHẾ', 'NỘI QUY', 'QUY ĐỊNH', 'ĐIỀU LỆ', 'KẾ HOẠCH', 'BÁO CÁO', 'HƯỚNG DẪN', 'CÔNG VĂN', 'TỜ TRÌNH', 'THÔNG BÁO', 'ĐỀ ÁN', 'PHƯƠNG ÁN', 'BIÊN BẢN', 'HỢP ĐỒNG', 'QUY TRÌNH', 'TIÊU CHUẨN', 'QUY CHUẨN', 'PHỤ LỤC', 'TÀI LIỆU'];
function detectMeta(lines) {
  const head = lines.slice(0, 60); const m = {};
  for (let i = 0; i < head.length; i++) {
    const t = cleanTitle(head[i]); if (!t) continue;
    if (!m.number) { const n = t.match(/(?:^|\s)[Ss]ố\s*[:.]?\s*([0-9A-Za-zĐđ]+(?:\/[0-9A-Za-zĐđ.\-]+)+)/u); if (n) m.number = n[1]; }
    if (!m.issued && !/hiệu lực/iu.test(t)) { const d = t.match(/ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/iu); if (d) m.issued = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`; }
    if (!m.doc_type) {
      const up = t.toUpperCase(); const dt = DOC_TYPES.find((k) => up === k || up.startsWith(k + ' '));
      if (dt && t === up) {
        m.doc_type = dt.charAt(0) + dt.slice(1).toLowerCase();
        let title = t; const nx = nextNonEmpty(head, i);
        if (up === dt && nx > 0) title = `${t} ${cleanTitle(head[nx])}`;
        m.title = title;
      }
    }
    if (!m.h1 && /^#\s+/.test(head[i])) m.h1 = cleanTitle(head[i]);
  }
  if (!m.title && !m.h1) { const f = head.map(cleanTitle).find((t) => t && t === t.toUpperCase() && /\p{Lu}{2,}\s+\p{Lu}{2,}/u.test(t) && t.length > 8); if (f) m.title = f; }
  const all = lines.join('\n');
  const e = all.match(/có hiệu lực(?: thi hành)?(?: kể)? từ ngày\s+(\d{1,2})(?:\s+tháng\s+|\/)(\d{1,2})(?:\s+năm\s+|\/)(\d{4})/iu);
  if (e) m.effective = `${e[3]}-${e[2].padStart(2, '0')}-${e[1].padStart(2, '0')}`;
  return m;
}

// ───────────────────────── outline parser
function matchesAnyLevel(line, profile) { const probe = line.replace(PROBE_STRIP, ''); return (profile.levels || []).some((L) => (L.raw ? line : probe).match(L.re)); }
function numToSeg(L, num) {
  let n = String(num ?? '').trim();
  if (L.roman) { const r = romanToInt(n); if (r) n = String(r); }
  return (L.key || '') + slug(n, 40);
}
/** Trả về danh sách node {line, index, type, id, title, parent, lvl} */
function parseOutline(lines, profile, { docId, seed = null, minLevel = -1, tail = true } = {}) {
  const nodes = []; let stack = seed ? [seed] : []; let fence = false; const used = new Map();
  const levels = profile.levels.filter((l) => l.index > minLevel);
  let inTail = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence || /^\s*\|/.test(line) || isAnchor(line) || BREAK_RE.test(line) || !line.trim()) continue;
    const probe = line.replace(PROBE_STRIP, '');
    if (tail && !inTail && profile.tailRe?.some((r) => r.test(probe))) {
      inTail = true; nodes.push({ line: i, index: -1, type: 'tail', id: `${docId}/_phan-cuoi`, title: 'Phần cuối (nơi nhận, chữ ký...)', parent: null, lvl: 0 });
      continue;
    }
    if (inTail) continue;
    for (const L of levels) {
      const m = (L.raw ? line : probe).match(L.re); if (!m) continue;
      const st = stack.slice(); while (st.length && st[st.length - 1] !== seed && st[st.length - 1].index >= L.index) st.pop();
      if (L.within && !st.some((n) => L.within.includes(n.type))) continue;
      const g = m.groups || {};
      let title = cleanTitle(line);
      const rest = (L.raw ? line : probe).slice(m[0].length);
      if (L.titleNext && !/\p{L}{3,}/u.test(rest.replace(/^[\s.:–-]+/, ''))) {
        const nx = nextNonEmpty(lines, i);
        if (nx > 0 && nx - i <= 3 && !matchesAnyLevel(lines[nx], profile)) title += ' – ' + cleanTitle(lines[nx]);
      }
      const parent = st[st.length - 1] || null;
      const base = L.flat ? docId : parent ? parent.id : docId;
      const seg = L.numFromTitle || !g.num ? slug(g.title || title, 40) : numToSeg(L, g.num);
      let id = `${base}/${seg}`;
      const c = (used.get(id) || 0) + 1; used.set(id, c); if (c > 1) id += `~${c}`;
      const node = { line: i, index: L.index, type: L.type, id, title, parent: parent?.id || null, lvl: L.index + 1 };
      nodes.push(node); st.push(node); stack = st;
      break;
    }
  }
  return nodes;
}
// end-line (exclusive) of each node using lvl rule
function nodeEnds(nodes, total) {
  return nodes.map((n, k) => { for (let j = k + 1; j < nodes.length; j++) if (nodes[j].lvl <= n.lvl) return nodes[j].line; return total; });
}

// ───────────────────────── build content (ingest)
function buildOutlineContent(lines, profile, docId, at) {
  const nodes = parseOutline(lines, profile, { docId });
  const ends = nodeEnds(nodes, lines.length);
  const byLine = new Map(nodes.map((n, k) => [n.line, { n, end: ends[k] }]));
  const res = [];
  const first = nodes.length ? nodes[0].line : lines.length;
  if (lines.slice(0, first).some((l) => l.trim())) res.push(anchorLine({ id: `${docId}/_mo-dau`, type: 'preamble', lvl: LEAF_LVL, v: 1, at, title: 'Phần mở đầu (căn cứ, trích yếu...)', sl: `1-${first}` }));
  for (let i = 0; i < lines.length; i++) {
    const hit = byLine.get(i);
    if (hit) res.push(anchorLine({ id: hit.n.id, type: hit.n.type, lvl: hit.n.lvl, v: 1, at, title: hit.n.title, sl: `${i + 1}-${hit.end}` }));
    res.push(lines[i]);
  }
  return { content: res, nodes };
}
function buildTableContent(lines, profile, docId, at, cfg) {
  const tables = findTables(lines);
  const inTable = new Set(); tables.forEach((t) => { for (let i = t.start; i <= t.end; i++) inTable.add(i); });
  const res = []; const nodes = []; const used = new Map();
  const uid = (id) => { const c = (used.get(id) || 0) + 1; used.set(id, c); return c > 1 ? `${id}~${c}` : id; };
  const pre = lines.filter((_, i) => !inTable.has(i));
  if (pre.some((l) => l.trim())) { res.push(anchorLine({ id: `${docId}/_mo-dau`, type: 'preamble', lvl: LEAF_LVL, v: 1, at, title: 'Phần mô tả ngoài bảng' })); res.push(...pre.join('\n').replace(/\n{3,}/g, '\n\n').trim().split('\n'), ''); }
  tables.forEach((t, ti) => {
    const multi = tables.length > 1;
    const idc = colIdx(t.hdr, profile.idColumns), gc = colIdx(t.hdr, profile.groupColumns);
    let tc = colIdx(t.hdr, profile.titleColumns); if (tc < 0 || tc === idc) tc = t.hdr.findIndex((_, i) => i !== idc && i !== gc);
    let tableId = docId;
    if (multi) {
      tableId = uid(`${docId}/t${ti + 1}`);
      res.push(anchorLine({ id: tableId, type: 'table', lvl: 1, v: 1, at, title: t.cap || `Bảng ${ti + 1}`, sl: `${t.start + 1}-${t.end + 1}` }), `## ${t.cap || 'Bảng ' + (ti + 1)}`, '');
      nodes.push({ id: tableId, type: 'table' });
    }
    const groups = new Map();
    for (const r of t.rows) { const g = gc >= 0 ? (r.cells[gc] || '(Chưa phân loại)') : ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
    for (const [g, rows] of groups) {
      let parent = multi ? tableId : null;
      if (gc >= 0) {
        const gid = uid(`${tableId}/g-${slug(g, 40)}`);
        res.push(anchorLine({ id: gid, type: 'group', lvl: 2, v: 1, at, parent: parent || undefined, title: `${t.hdr[gc]}: ${g}` }), `## ${t.hdr[gc]}: ${g}`, '');
        nodes.push({ id: gid, type: 'group' }); parent = gid;
      }
      rows.forEach((r, k) => {
        const idv = idc >= 0 ? r.cells[idc] : '';
        const id = uid(`${docId}/${idv ? slug(idv, 50) : 'r' + (r.line + 1)}`);
        const tv = tc >= 0 ? r.cells[tc] : '';
        const title = [idv, tv].filter(Boolean).join(' — ') || `Dòng ${r.line + 1}`;
        res.push(anchorLine({ id, type: 'record', lvl: 3, v: 1, at, title: title.slice(0, 160), sl: String(r.line + 1) }), `### ${title}`);
        t.hdr.forEach((h, ci) => { const v = r.cells[ci] ?? ''; if (v || cfg.keepEmptyCells) res.push(`- **${h}**: ${v}`); });
        res.push('');
        nodes.push({ id, type: 'record' });
      });
    }
  });
  return { content: res, nodes };
}
function splitContent(content, maxLines) {
  if (content.length <= maxLines) return [content];
  const anchors = []; content.forEach((l, i) => { const a = getAnchor(l); if (a) anchors.push({ i, lvl: +a.lvl }); });
  const lvls = [...new Set(anchors.map((a) => a.lvl).filter((l) => l > 0 && l < LEAF_LVL))].sort((a, b) => a - b);
  const sizeAt = (L) => { let mx = 0; anchors.forEach((a, k) => { if (a.lvl !== L) return; let e = content.length; for (let j = k + 1; j < anchors.length; j++) if (anchors[j].lvl <= L) { e = anchors[j].i; break; } mx = Math.max(mx, e - a.i); }); return mx; };
  let splitLvl = lvls[lvls.length - 1];
  for (const L of lvls) if (sizeAt(L) <= maxLines) { splitLvl = L; break; }
  const bounds = anchors.filter((a) => a.lvl <= splitLvl).map((a) => a.i);
  const parts = []; let cur = []; let segStart = 0;
  const cuts = [...bounds.filter((b) => b > 0), content.length];
  for (const c of cuts) {
    const seg = content.slice(segStart, c);
    if (cur.length && cur.length + seg.length > maxLines) { parts.push(cur); cur = []; }
    cur = cur.concat(seg); segStart = c;
  }
  if (cur.length) parts.push(cur);
  return parts;
}

// ───────────────────────── registry / index
function listDocFiles(dir) { return fs.readdirSync(dir).filter((f) => /^(content|part-\d+)\.md$/.test(f)).sort((a, b) => (a === 'content.md' ? -1 : b === 'content.md' ? 1 : a.localeCompare(b, 'en', { numeric: true }))); }
function walkStructure(root) {
  const groups = []; const docs = [];
  (function walk(dir, parentGroup) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!e.isDirectory() || e.name.startsWith('.') || RESERVED.has(e.name)) continue;
      const full = path.join(dir, e.name); const r = rel(root, full);
      if (exists(path.join(full, '_doc.md'))) docs.push({ dir: full, rel: r, group: parentGroup });
      else {
        const fm = readFM(path.join(full, '_group.md'));
        groups.push({ path: r, parent: parentGroup, title: fm.title || e.name, desc: fm.desc || fm.description || '', tags: fm.tags || [] });
        walk(full, r);
      }
    }
  })(root, '');
  return { groups, docs };
}
function signature(root) {
  const { docs, groups } = walkStructure(root); const parts = [];
  for (const g of groups) { const f = path.join(root, g.path, '_group.md'); if (exists(f)) { const s = fs.statSync(f); parts.push(f + s.mtimeMs + s.size); } }
  for (const d of docs) for (const f of ['_doc.md', ...listDocFiles(d.dir)]) { const p = path.join(d.dir, f); if (exists(p)) { const s = fs.statSync(p); parts.push(p + s.mtimeMs + s.size); } }
  const pf = path.join(root, '_meta', 'profiles'); if (exists(pf)) for (const f of fs.readdirSync(pf)) { const s = fs.statSync(path.join(pf, f)); parts.push(f + s.mtimeMs); }
  return hash(parts.join('|'));
}

const fileCache = new Map();
function fileLines(root, relFile) { if (!fileCache.has(relFile)) fileCache.set(relFile, toLines(rd(path.join(root, relFile)))); return fileCache.get(relFile); }

function buildRegistry(root, profiles, cfg) {
  fileCache.clear();
  const { groups, docs: docDirs } = walkStructure(root);
  const docs = {}; const units = {}; const problems = [];
  for (const dd of docDirs) {
    const fm = readFM(path.join(dd.dir, '_doc.md'));
    const id = fm.id || path.basename(dd.dir);
    if (docs[id]) problems.push(`Trùng doc id "${id}" (${dd.rel})`);
    const files = listDocFiles(dd.dir).map((f) => `${dd.rel}/${f}`);
    const doc = { id, path: dd.rel, group: dd.group, title: fm.title || id, doc_type: fm.doc_type || '', number: fm.number || '', issuer: fm.issuer || '', issued: fm.issued || '', effective: fm.effective || '', status: fm.status || '', fidelity: fm.fidelity || 'verbatim', profile: fm.profile || 'markdown-headings', tags: fm.tags || [], source: fm.source || '', desc: fm.desc || '', files, roots: [], unitCount: 0, lines: 0 };
    docs[id] = doc;
    let carry = [];
    for (const f of files) {
      const lines = fileLines(root, f); doc.lines += lines.length;
      let firstBreak = lines.findIndex((l) => BREAK_RE.test(l)); if (firstBreak < 0) firstBreak = lines.length;
      // main body with carried stack
      let stack = carry.map((u) => ({ rec: u, start: 0, ext: true }));
      const close = (e, end) => {
        while (end >= e.start && !lines[end]?.trim()) end--;
        if (end < e.start) return;
        e.rec.spans.push({ file: f, start: e.start + 1, end: end + 1 });
      };
      const newRec = (a, i, parent, appended) => {
        const nx = nextNonEmpty(lines, i);
        const rec = { id: a.id, v: +a.v || 1, type: a.type || 'section', lvl: +a.lvl || 1, title: a.title || (nx > 0 ? cleanTitle(lines[nx]) : ''), at: a.at || '', eff: a.eff || '', status: a.status || 'current', patch: a.patch ? 1 : 0, note: a.note || '', src: a.src || '', sl: a.sl || '', parent: a.parent || parent || null, doc: id, appended, file: f, line: i + 1, spans: [] };
        if (!a.id) { problems.push(`${f}:${i + 1} anchor thiếu id`); return null; }
        return rec;
      };
      const push = (rec) => { if (!rec) return; (units[rec.id] ||= { id: rec.id, doc: id, versions: [] }).versions.push(rec); };
      for (let i = 0; i < firstBreak; i++) {
        const a = getAnchor(lines[i]); if (!a) continue;
        const lvl = +a.lvl || 1;
        while (stack.length && stack[stack.length - 1].rec.lvl >= lvl) close(stack.pop(), i - 1);
        const parentRec = [...stack].reverse().find((e) => e.rec.lvl < LEAF_LVL);
        const rec = newRec(a, i, lvl >= LEAF_LVL || lvl === 0 ? null : parentRec?.rec.id, false); push(rec);
        if (rec) stack.push({ rec, start: i });
      }
      for (const e of stack) close(e, firstBreak - 1);
      carry = stack.filter((e) => e.rec.lvl < LEAF_LVL && e.rec.lvl > 0).map((e) => e.rec);
      // updates section
      let ust = [];
      for (let i = firstBreak; i < lines.length; i++) {
        if (BREAK_RE.test(lines[i])) { for (const e of ust) close(e, i - 1); ust = []; continue; }
        const a = getAnchor(lines[i]); if (!a) continue;
        const lvl = +a.lvl || 1;
        while (ust.length && ust[ust.length - 1].rec.lvl >= lvl) close(ust.pop(), i - 1);
        const rec = newRec(a, i, ust[ust.length - 1]?.rec.id, true);
        if (rec) { rec.head = ust.length === 0 ? 1 : 0; push(rec); ust.push({ rec, start: i }); }
      }
      for (const e of ust) close(e, lines.length - 1);
    }
  }
  // merge versions, parents, children
  for (const u of Object.values(units)) {
    u.versions.sort((a, b) => a.v - b.v);
    const vs = new Set(); for (const r of u.versions) { if (vs.has(r.v)) problems.push(`Trùng phiên bản ${u.id} v${r.v}`); vs.add(r.v); }
    const first = u.versions[0];
    for (const r of u.versions) if (!r.parent) r.parent = first.parent;
    const cur = u.versions[u.versions.length - 1];
    Object.assign(u, { head: first.head || 0, type: first.type, lvl: first.lvl, title: cur.title || first.title, parent: first.parent, cur: cur.v, status: cur.status, at: cur.at, appended: first.appended, children: [] });
    if (docs[u.doc]) docs[u.doc].unitCount++;
  }
  const order = Object.values(units).sort((a, b) => {
    const A = a.versions[0], B = b.versions[0]; const fa = docs[a.doc].files.indexOf(A.file), fb = docs[b.doc].files.indexOf(B.file);
    return a.doc.localeCompare(b.doc) || (A.appended - B.appended) || fa - fb || A.line - B.line;
  });
  for (const u of order) {
    if (u.parent && units[u.parent]) units[u.parent].children.push(u.id);
    else { if (u.parent && !units[u.parent]) problems.push(`${u.id}: parent "${u.parent}" không tồn tại`); docs[u.doc].roots.push(u.id); }
  }
  // fields for records / any unit with "- **K**: V"
  for (const u of Object.values(units)) {
    if (u.type !== 'record' && !u.versions.some((r) => r.patch)) continue;
    u.fields = mergedFields(root, u);
  }
  // hashes & ledger
  const ledgerFile = path.join(root, '_meta', 'ledger.json');
  let ledger = {}; try { ledger = JSON.parse(rd(ledgerFile)); } catch { }
  const violations = []; let ledgerChanged = false;
  for (const u of Object.values(units)) for (const r of u.versions) {
    r.hash = hash(ownBlock(root, r).join('\n'));
    const k = `${u.id}@${r.v}`;
    if (!(k in ledger)) { ledger[k] = r.hash; ledgerChanged = true; }
    else if (ledger[k] !== r.hash) violations.push(`${k} (${r.file} L${r.spans[0]?.start}) — nội dung đã bị sửa trực tiếp sau khi ghi nhận`);
  }
  if (ledgerChanged) wr(ledgerFile, JSON.stringify(ledger, null, 0));
  return { version: 1, generatedAt: nowISO(cfg.tz), sig: signature(root), groups, docs, units, problems, violations };
}
function spanText(root, rec) { const L = []; for (const s of rec.spans) L.push(...fileLines(root, s.file).slice(s.start - 1, s.end)); return L; }
function ownBlock(root, rec) { const s = rec.spans[0]; const head = s ? [fileLines(root, s.file)[s.start - 1]] : []; return head.concat(ownLines(root, rec)); }
function ownLines(root, rec) { // depth-0 lines of a version (without child content)
  const res = []; let first = true;
  for (const s of rec.spans) { const lines = fileLines(root, s.file); for (let i = s.start - 1; i < s.end; i++) { if (isAnchor(lines[i])) { if (first) { first = false; continue; } return res; } res.push(lines[i]); } }
  return res;
}
function parseFields(lines) { const f = {}; for (const l of lines) { const m = l.match(FIELD_RE); if (m) f[m[1].trim()] = m[2].trim(); } return f; }
function mergedFields(root, u, uptoV = Infinity) {
  let f = {};
  for (const r of u.versions) { if (r.v > uptoV) break; const pf = parseFields(ownLines(root, r)); f = r.patch ? { ...f, ...pf } : pf; }
  return f;
}

function regPath(root) { return path.join(root, '_meta', 'registry.json'); }
function loadRegistry(root) { try { return JSON.parse(rd(regPath(root))); } catch { return null; } }
function indexAll(root, { quiet = false } = {}) {
  if (!exists(root)) die(`Chưa có kho tri thức tại ${root}. Chạy: node kb.mjs init --root ${root}`);
  const cfg = loadCfg(root); const profiles = loadProfiles(root);
  const reg = buildRegistry(root, profiles, cfg);
  wr(regPath(root), JSON.stringify(reg));
  writeIndexes(root, reg, profiles, cfg);
  if (!quiet) {
    out(`✔ Index: ${Object.keys(reg.docs).length} văn bản, ${Object.keys(reg.units).length} mục, ${reg.groups.length} nhóm.`);
    reg.problems.forEach((p) => warn(p)); reg.violations.forEach((v) => warn('APPEND-ONLY: ' + v));
  }
  return reg;
}
function ensureIndex(root) {
  const reg = loadRegistry(root);
  if (reg && reg.sig === signature(root)) return reg;
  process.stderr.write('… registry cũ/thiếu → đang index lại\n');
  return indexAll(root, { quiet: true });
}

// ───────────────────────── INDEX.md generation
const fmtSpans = (spans, prevFile) => spans.map((s) => `${s.file.split('/').pop() === prevFile ? '' : s.file.split('/').pop() + ' '}L${s.start}–${s.end}`).join(', ');
function docCiteExample(reg, doc, profiles) {
  const p = profiles[doc.profile]; return p?.cite ? p.cite.replace(/<doc>/g, doc.id) : `${doc.id}/...`;
}
function writeIndexes(root, reg, profiles, cfg) {
  const tool = `node ${path.basename(root)}/_tools/kb.mjs`;
  const docsIn = (g) => Object.values(reg.docs).filter((d) => d.group === g);
  const subGroups = (g) => reg.groups.filter((x) => x.parent === g);
  const countDeep = (g) => { let d = 0, u = 0; for (const doc of Object.values(reg.docs)) if (doc.group === g || doc.group.startsWith(g + '/')) { d++; u += doc.unitCount; } return { d, u }; };
  const recent = Object.values(reg.units).flatMap((u) => u.versions.filter((r) => r.v > 1 || r.appended).map((r) => ({ u, r }))).sort((a, b) => (b.r.at || '').localeCompare(a.r.at || '')).slice(0, 15);
  // root
  const R = [`# ${cfg.title}`, '', '> Sinh tự động bởi `kb index` — không sửa tay. Mô tả nhóm sửa ở `_group.md`, mô tả văn bản ở `_doc.md`.', '',
    '## Cách tra cứu (dành cho AI agent)', '',
    '1. Đọc file này → chọn nhóm → mở `<nhóm>/INDEX.md` → mở `<văn bản>/INDEX.md` (mục lục có **id** và **dải dòng**).',
    `2. Đọc đúng đoạn: \`${tool} read <id>\` (mặc định trả phiên bản MỚI NHẤT, kèm danh sách mục con).`,
    `3. Chưa biết ở đâu: \`${tool} find "từ khóa" --limit 5\` (không dấu cũng được).`,
    `4. Trích dẫn tự nhiên: \`${tool} read <doc-id> "điều 5 khoản 2 điểm a"\`.`,
    '5. Không sửa nội dung cũ. Có thông tin/phiên bản mới → `kb update` (ghi nối kèm dấu thời gian). Xem `_meta/QUERY_GUIDE.md`.', '',
    '## Nhóm tri thức', '', '| Nhóm | Mô tả | Văn bản | Mục |', '|---|---|---|---|'];
  for (const g of subGroups('')) { const c = countDeep(g.path); R.push(`| [${g.title}](${g.path}/INDEX.md) \`${g.path}\` | ${g.desc} | ${c.d} | ${c.u} |`); }
  const rootDocs = docsIn(''); if (rootDocs.length) { R.push('', '## Văn bản ở gốc', ''); rootDocs.forEach((d) => R.push(`- [${d.title}](${d.path}/INDEX.md) \`${d.id}\``)); }
  if (recent.length) { R.push('', '## Cập nhật gần đây', ''); recent.forEach(({ u, r }) => R.push(`- ${day(r.at)} \`${u.id}\` v${r.v}${r.status !== 'current' ? ' [' + r.status + ']' : ''}${r.note ? ' — ' + r.note : ''}`)); }
  wr(path.join(root, 'INDEX.md'), R.join('\n') + '\n');
  // groups
  for (const g of reg.groups) {
    const up = path.posix.relative(g.path, g.parent || '.') || '.';
    const G = [`# ${g.title}`, '', `\`${g.path}\` · ↑ [Lên trên](${up}/INDEX.md)`, ''];
    if (g.desc) G.push(g.desc, '');
    const sg = subGroups(g.path);
    if (sg.length) { G.push('## Nhóm con', '', '| Nhóm | Mô tả | Văn bản |', '|---|---|---|'); sg.forEach((s) => G.push(`| [${s.title}](${path.posix.basename(s.path)}/INDEX.md) | ${s.desc} | ${countDeep(s.path).d} |`)); G.push(''); }
    const ds = docsIn(g.path);
    if (ds.length) {
      G.push('## Văn bản', '', '| Doc id | Tên | Loại | Số hiệu | Hiệu lực | Mục | Ghi chú |', '|---|---|---|---|---|---|---|');
      ds.forEach((d) => G.push(`| [\`${d.id}\`](${path.posix.basename(d.path)}/INDEX.md) | ${d.title} | ${d.doc_type} | ${d.number} | ${d.effective || d.issued} | ${d.unitCount} | ${[d.status, d.fidelity !== 'verbatim' ? d.fidelity : '', d.desc].filter(Boolean).join(' · ')} |`));
    }
    wr(path.join(root, g.path, 'INDEX.md'), G.join('\n') + '\n');
  }
  // docs
  for (const d of Object.values(reg.docs)) {
    const p = profiles[d.profile] || {}; const skip = new Set(p.outlineSkip || []);
    const up = path.posix.relative(d.path, d.group || '.') || '.';
    const D = [`# ${d.title}`, '', `↑ [Nhóm](${up}/INDEX.md)`, '',
      `- **doc id**: \`${d.id}\` · loại: ${d.doc_type || '—'} · số hiệu: ${d.number || '—'} · ban hành: ${d.issued || '—'} · hiệu lực: ${d.effective || '—'}${d.status ? ' · tình trạng: ' + d.status : ''}`,
      `- **độ trung thực**: ${d.fidelity}${d.fidelity !== 'verbatim' ? ' (đã rút gọn — cần nguyên văn thì dùng `kb source <id>`)' : ''} · **profile**: ${d.profile} · **tags**: ${d.tags.join(', ') || '—'}`,
      `- **tệp**: ${d.files.map((f) => f.split('/').pop()).join(', ')} (${d.lines} dòng)${d.source ? ' · **nguồn**: `' + d.source + '`' : ''}`,
      `- **mẫu id**: ${docCiteExample(reg, d, profiles)}`];
    if (d.desc) D.push('', d.desc);
    D.push('', '## Mục lục (id · vị trí)', '');
    const entries = [];
    (function rec(ids, depth) { for (const id of ids) { const u = reg.units[id]; if (u.appended) continue; if (!skip.has(u.type)) entries.push({ u, depth }); rec(u.children, skip.has(u.type) ? depth : depth + 1); } })(d.roots, 0);
    let maxDepth = Infinity; while (entries.filter((e) => e.depth <= maxDepth).length > cfg.outlineMax && maxDepth > 0) maxDepth = maxDepth === Infinity ? Math.max(...entries.map((e) => e.depth)) - 1 : maxDepth - 1;
    let prevFile = '';
    for (const { u, depth } of entries.filter((e) => e.depth <= maxDepth)) {
      const r = u.versions[0]; const f = r.spans[0]?.file.split('/').pop();
      const kids = u.children.filter((c) => skip.has(reg.units[c].type)).length;
      D.push(`${'  '.repeat(depth)}- \`${u.id}\` ${u.title}${kids ? ` (${kids} mục con)` : ''} · ${fmtSpans(r.spans, prevFile)}${u.cur > 1 ? ` · ⟳v${u.cur} ${day(u.at)}` : ''}${u.status !== 'current' ? ` · [${u.status}]` : ''}`);
      prevFile = f;
    }
    if (maxDepth !== Infinity) D.push('', `> Mục lục rút gọn tới độ sâu ${maxDepth}. Dùng \`kb tree <id>\` để xem sâu hơn.`);
    const upd = Object.values(reg.units).filter((u) => u.doc === d.id).flatMap((u) => u.versions.filter((r) => r.appended).map((r) => ({ u, r }))).sort((a, b) => (a.r.at || '').localeCompare(b.r.at || ''));
    if (upd.length) { D.push('', '## Cập nhật / bổ sung (append-only)', ''); upd.forEach(({ u, r }) => D.push(`- \`${u.id}\` v${r.v} ${day(r.at)}${r.eff ? ' hiệu lực ' + r.eff : ''}${r.status !== 'current' ? ' [' + r.status + ']' : ''}${r.patch ? ' (vá trường)' : ''}${r.note ? ' — ' + r.note : ''} · ${fmtSpans(r.spans)}`)); }
    wr(path.join(root, d.path, 'INDEX.md'), D.join('\n') + '\n');
  }
  writeGuide(root, reg, profiles, cfg, tool);
}
function writeGuide(root, reg, profiles, cfg, tool) {
  const usedProfiles = [...new Set(Object.values(reg.docs).map((d) => d.profile))];
  const G = [`# Hướng dẫn truy vấn — ${cfg.title}`, '', '> Sinh tự động bởi `kb index`. Chạy lệnh từ thư mục gốc dự án; script tự nhận gốc kho.', '',
    '## Quy trình đọc tối thiểu token', '',
    '1. `INDEX.md` gốc → INDEX nhóm → INDEX văn bản (chỉ đọc mục lục, không đọc content.md cả file).',
    `2. \`${tool} read <id> --depth 0\` → chỉ phần thân của mục + danh sách id mục con; đi sâu dần bằng \`read <id-con>\`.`,
    `3. Chỉ dùng \`read <id>\` không giới hạn khi thật cần toàn văn. \`--max N\` để cắt số dòng.`,
    '4. Nếu tự đọc file: dùng dải dòng `Lx–y` trong INDEX (vd. công cụ Read với offset/limit).', '',
    '## Lệnh', '', '```',
    `${tool} find "từ khóa" [--doc ID] [--group nhom/con] [--type dieu,khoan] [--where "Trạng thái=Đang xử lý"] [--where "Phòng~ke toan"] [--since 2026-01-01] [--any] [--limit 10] [--json]`,
    `${tool} read <id> [--depth N] [--v N] [--asof YYYY-MM-DD] [--history] [--all-versions] [--source] [--max N] [--raw]`,
    `${tool} read <doc-id> "điều 5 khoản 2 điểm a"      # trích dẫn tự nhiên`,
    `${tool} tree [<group>|<doc-id>|<id>] [--depth 2]`,
    `${tool} update <id> --text "..." | --file new.md | --set "Trường=giá trị" [--eff YYYY-MM-DD] [--status current|amended|repealed] [--note ".."] [--src "QĐ 12/2026"]`,
    `${tool} add --parent <id> | --doc <doc-id>  (--text|--file|--set ...) [--type khoan --num 4 | --id x] [--title ..]`,
    `${tool} ingest file.md --group nhom/con [--id doc-id] [--profile auto] [--fidelity verbatim|condensed|outline] [--raw goc.pdf]`,
    `${tool} verify | stats | backup | index`, '```', '',
    '## Ngữ nghĩa phiên bản', '',
    '- Mỗi mục có `v` (1,2,3...), `at` (thời điểm ghi), `eff` (ngày hiệu lực, nếu có), `status` (current | amended | repealed).',
    '- Nội dung cũ KHÔNG bao giờ bị sửa: bản mới được ghi nối ở cuối file, sau `<!-- @kb-break -->`.',
    '- `read` mặc định ghép bản mới nhất vào đúng vị trí (đánh dấu ⟳). `--asof` xem trạng thái tại một ngày; `--history` xem lịch sử.',
    '- Bản vá trường (`--set`, dùng cho bảng công việc/nhân sự) được gộp đè theo thứ tự phiên bản.', '',
    '## Quy ước id theo văn bản', '', '| Doc id | Tên | Profile | Mẫu id |', '|---|---|---|---|'];
  for (const d of Object.values(reg.docs)) G.push(`| \`${d.id}\` | ${d.title} | ${d.profile} | ${docCiteExample(reg, d, profiles)} |`);
  G.push('', '## Profile đang dùng', '');
  for (const n of usedProfiles) G.push(`- **${n}** — ${profiles[n]?.label || '(không tìm thấy profile!)'}`);
  G.push('', '## Anchor', '', 'Mỗi mục bắt đầu bằng một dòng `<!-- @kb id=... type=... lvl=... v=... at=... title="..." -->`. Phạm vi mục kéo tới anchor kế tiếp có `lvl` ≤ lvl của nó, hoặc tới `<!-- @kb-break -->`. Registry `_meta/registry.json` là cache, sinh lại bằng `kb index`.');
  wr(path.join(root, '_meta', 'QUERY_GUIDE.md'), G.join('\n') + '\n');
}

// ───────────────────────── render
function pickVersion(u, o) {
  if (o.v) { const r = u.versions.find((x) => x.v === +o.v); if (!r) die(`${u.id} không có v${o.v}`); return r; }
  if (o.asof) { const c = u.versions.filter((r) => (r.eff || day(r.at)) <= o.asof); return c[c.length - 1] || null; }
  return u.versions[u.versions.length - 1];
}
function marker(u, r, extra = '') { return `[#${u.id}${r.v > 1 ? ` v${r.v} @${day(r.eff || r.at)}` : ''}${r.status !== 'current' ? ' ' + r.status.toUpperCase() : ''}${extra}]`; }
function renderVersion(root, reg, u, r, o, depthBudget) {
  const res = []; const hidden = [];
  if (r.patch) {
    const fields = mergedFields(root, u, r.v);
    const base = [...u.versions].filter((x) => x.v <= r.v && !x.patch).pop() || u.versions[0];
    const lines = renderVersion(root, reg, u, base, o, depthBudget).lines;
    const done = new Set();
    const merged = lines.map((l) => { const m = l.match(FIELD_RE); if (m && m[1].trim() in fields) { done.add(m[1].trim()); return `- **${m[1].trim()}**: ${fields[m[1].trim()]}${fields[m[1].trim()] !== m[2].trim() ? '  ⟳' : ''}`; } return l; });
    for (const [k, v] of Object.entries(fields)) if (!done.has(k)) merged.push(`- **${k}**: ${v}  ⟳`);
    const pv = u.versions.filter((x) => x.patch && x.v > base.v && x.v <= r.v).map((x) => `v${x.v}@${day(x.at)}${x.note ? ' ' + x.note : ''}`);
    merged.push(`_(⟳ đã gộp bản vá: ${pv.join('; ')})_`);
    return { lines: merged, hidden: [] };
  }
  const stack = [{ lvl: r.lvl }]; let hide = false; let skipUntil = null; let first = true;
  for (const s of r.spans) {
    const lines = fileLines(root, s.file);
    for (let i = s.start - 1; i < s.end; i++) {
      if (skipUntil && s.file === skipUntil.file && i + 1 <= skipUntil.end) continue;
      skipUntil = null;
      const a = getAnchor(lines[i]);
      if (!a) { if (!hide) res.push(lines[i]); continue; }
      if (first) { first = false; continue; }
      const lvl = +a.lvl || 1;
      while (stack.length > 1 && stack[stack.length - 1].lvl >= lvl) stack.pop();
      const d = stack.length; stack.push({ lvl });
      const cu = reg.units[a.id];
      if (d > depthBudget) { hide = true; if (d === depthBudget + 1 && cu) hidden.push(cu); continue; }
      hide = false;
      if (!cu) { res.push(o.raw ? lines[i] : `[#${a.id}]`); continue; }
      const orig = cu.versions.find((x) => x.v === (+a.v || 1));
      const want = o.noLatest ? orig : pickVersion(cu, o) || orig;
      if (want && orig && want.v !== orig.v) {
        const sub = renderVersion(root, reg, cu, want, o, depthBudget - d);
        res.push(`${marker(cu, want, ` ⟳ thay v${orig.v}`)}`, ...sub.lines);
        hidden.push(...sub.hidden);
        const lastSpan = orig.spans[orig.spans.length - 1]; skipUntil = { file: lastSpan.file, end: lastSpan.end };
        stack.pop();
        continue;
      }
      res.push(o.raw ? lines[i] : marker(cu, orig));
    }
  }
  return { lines: res, hidden };
}
function appendedDescendants(reg, rootId) {
  const res = []; const isDesc = (id) => { let p = reg.units[id]?.parent, n = 0; while (p && n++ < 50) { if (p === rootId) return true; p = reg.units[p]?.parent; } return false; };
  for (const u of Object.values(reg.units)) if (u.appended && u.head && isDesc(u.id)) res.push(u);
  return res;
}
function isDescOrSelf(reg, id, rootId) { let p = id, n = 0; while (p && n++ < 50) { if (p === rootId) return true; p = reg.units[p]?.parent; } return false; }

// ───────────────────────── citation resolve
function resolveCitation(reg, profiles, docId, text) {
  const doc = reg.docs[docId]; if (!doc) return null;
  const p = profiles[doc.profile]; if (!p?.levels) return null;
  const words = { phan: 'phan', chuong: 'chuong', muc: 'muc', 'tieu muc': 'tieumuc', dieu: 'dieu', khoan: 'khoan', diem: 'diem' };
  const re = /(tieu muc|phan|chuong|muc|dieu|khoan|diem)\s+([0-9a-z]+)/g; const f = fold(text).replace(/đ/g, 'd'); let m; let base = docId; let found = false;
  const raw = String(text).normalize('NFC');
  const rawNums = [...raw.matchAll(/(?:tiểu mục|phần|chương|mục|điều|khoản|điểm)\s+([0-9A-Za-zĐđ]+)/giu)].map((x) => x[1]);
  let k = 0;
  while ((m = re.exec(f))) {
    const type = words[m[1]]; const L = p.levels.find((l) => l.type === type); const num = rawNums[k++] ?? m[2];
    if (!L) continue;
    base = `${L.flat ? docId : base}/${numToSeg(L, num.toLowerCase())}`; found = true;
  }
  return found ? base : null;
}
function getUnit(reg, profiles, pos) {
  let id = pos[0]; if (!id) die('Thiếu id');
  if (pos[1] && reg.docs[pos[0]]) { const r = resolveCitation(reg, profiles, pos[0], pos.slice(1).join(' ')); if (r) id = r; }
  if (reg.units[id]) return reg.units[id];
  if (reg.docs[id]) die(`"${id}" là doc id. Xem mục lục: tree ${id}  hoặc mở ${reg.docs[id].path}/INDEX.md`);
  const cands = Object.keys(reg.units).filter((k) => k.endsWith('/' + id) || k.includes(id)).slice(0, 8);
  die(`Không tìm thấy id "${id}".${cands.length ? ' Gần giống: ' + cands.join(', ') : ''}`);
}

// ───────────────────────── commands
const C = {};
C.help = () => out(`kb.mjs — Markdown Knowledge Tree
Gốc kho: --root <dir> | env KB_ROOT | thư mục cha của _tools | ./knowledge

  init [--title "Tên kho"] [--tz +07:00]      Tạo kho + copy công cụ vào <root>/_tools
  group <path> [--title ..] [--desc ..]         Tạo/cập nhật nhóm (vd. phap-ly/dat-dai)
  detect <file.md>                              Đoán profile + metadata
  normalize <in> [--out f.md]                   Chuẩn hoá md thô (NFC, nối dòng gãy, bỏ số trang)
  csv2md <in.csv> [--out f.md] [--delim ,]      CSV → bảng Markdown
  ingest <file.md> --group <path> [--id ..] [--title ..] [--profile auto|tên] [--doc-type ..]
         [--number ..] [--issued ..] [--effective ..] [--issuer ..] [--tags a,b] [--desc ..]
         [--fidelity verbatim|condensed|outline] [--raw <file gốc>] [--split 800] [--dry-run] [--force]
  index                                         Sinh lại registry + INDEX.md + QUERY_GUIDE.md
  find "<q>" [--doc][--group][--type][--where k=v|k~v][--since][--any][--all-versions][--limit][--json]
  read <id> | read <doc-id> "điều 5 khoản 2"  [--depth N][--v N][--asof D][--history][--all-versions]
         [--source][--max N][--raw][--no-latest]
  tree [target] [--depth N]
  update <id> (--text|--file|--set K=V ...) [--eff D][--status ..][--note ..][--src ..][--title ..][--at ISO]
  add (--parent <id>|--doc <doc-id>) (--text|--file|--set ...) [--type t --num n | --id x][--title ..]
  seal <doc-id>        Chấp nhận nội dung hiện tại làm mốc (sau khi rút gọn thủ công)
  verify               Kiểm tra anchor, phiên bản, vi phạm append-only
  stats | backup [--out dir]`);

C.init = (pos, o, root) => {
  for (const d of ['_meta/profiles', '_sources/raw', '_sources/normalized', '_tools/profiles']) fs.mkdirSync(path.join(root, d), { recursive: true });
  const cfgF = path.join(root, '_meta', 'config.json');
  if (!exists(cfgF)) wr(cfgF, JSON.stringify({ title: o.title || 'Kho tri thức', splitLines: 800, tz: o.tz || '+07:00', outlineMax: 400, readMax: 400, keepEmptyCells: false }, null, 2) + '\n');
  if (path.resolve(SELF_DIR) !== path.resolve(root, '_tools')) {
    fs.copyFileSync(SELF, path.join(root, '_tools', 'kb.mjs'));
    for (const f of fs.readdirSync(path.join(SELF_DIR, 'profiles'))) fs.copyFileSync(path.join(SELF_DIR, 'profiles', f), path.join(root, '_tools', 'profiles', f));
  }
  const pr = path.join(root, '_meta', 'profiles', 'README.md');
  if (!exists(pr)) wr(pr, '# Profile riêng của kho\n\nĐặt file `<tên>.json` ở đây để thêm/ghi đè profile (cùng `name` sẽ ghi đè profile trong `_tools/profiles`). Xem cấu trúc trong `_tools/profiles/legal-vn.json`.\n');
  const cl = path.join(root, '_meta', 'CHANGELOG.md'); if (!exists(cl)) wr(cl, '# Nhật ký thay đổi kho tri thức (append-only)\n\n');
  indexAll(root);
  out(`✔ Kho tri thức: ${root}\n  Công cụ: node ${rel(process.cwd(), path.join(root, '_tools', 'kb.mjs'))} help`);
};
function logChange(root, cfg, action, what) { fs.appendFileSync(path.join(root, '_meta', 'CHANGELOG.md'), `- ${nowISO(cfg.tz)} · ${action} · ${what}\n`); }

C.group = (pos, o, root) => {
  const g = pos[0]; if (!g) die('Thiếu đường dẫn nhóm');
  const segs = g.split('/').filter(Boolean);
  segs.forEach((s, i) => { if (RESERVED.has(s) || s.startsWith('.')) die(`Tên nhóm không hợp lệ: ${s}`); const p = path.join(root, ...segs.slice(0, i + 1)); fs.mkdirSync(p, { recursive: true }); const f = path.join(p, '_group.md'); if (!exists(f)) wr(f, writeFM({ title: s, desc: '' }, 'Ghi chú nhóm (tuỳ chọn).')); });
  const f = path.join(root, ...segs, '_group.md'); const fm = readFM(f);
  if (o.title) fm.title = o.title; if (o.desc) fm.desc = o.desc; if (o.tags) fm.tags = String(o.tags).split(',').map((x) => x.trim());
  wr(f, writeFM(fm, fm.__body));
  indexAll(root, { quiet: true }); out(`✔ Nhóm ${g}`);
};

C.detect = (pos, o, root) => {
  if (!pos[0]) die('Thiếu file'); const lines = toLines(rd(pos[0])); const profiles = loadProfiles(root);
  const sc = detectProfile(lines, profiles); out('Profile (điểm):'); sc.forEach((s) => out(`  ${s.name.padEnd(20)} ${s.score}`));
  out('Metadata: ' + JSON.stringify(detectMeta(lines)));
  out(`Bảng: ${findTables(lines).length} · Dòng: ${lines.length}`);
};

C.normalize = (pos, o) => {
  if (!pos[0]) die('Thiếu file'); const profiles = loadProfiles(null);
  const src = toLines(rd(pos[0]).replace(/\f/g, '\n').replace(/\u00a0/g, ' ').replace(/[\u200b\ufeff]/g, ''));
  const isMarker = (l) => Object.values(profiles).some((p) => p.mode === 'outline' && p.name !== 'markdown-headings' && matchesAnyLevel(l, p));
  const res = [];
  for (let raw of src) {
    let l = raw.replace(/\s+$/, '');
    if (/^\s*(-\s*)?\d{1,4}(\s*-)?\s*$/.test(l) || /^\s*(Trang|Page)\s+\d+(\s*\/\s*\d+)?\s*$/i.test(l)) continue;
    const prev = res[res.length - 1];
    if (prev !== undefined && prev.trim() && l.trim() && !/^\s*([#>|`-]|\*\s|\d+\.\s)/.test(l) && !isMarker(l) && !/^\s*[#|]/.test(prev)
      && !/[.:;!?)"”»]$/.test(prev.trim()) && /^\s*\p{Ll}/u.test(l)) { res[res.length - 1] = prev + ' ' + l.trim(); continue; }
    res.push(l);
  }
  const txt = res.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  if (o.out) { wr(o.out, txt); out(`✔ ${o.out} (${src.length} → ${res.length} dòng)`); } else process.stdout.write(txt);
};

C.csv2md = (pos, o) => {
  if (!pos[0]) die('Thiếu file'); const t = rd(pos[0]).replace(/^\ufeff/, '').normalize('NFC'); const d = o.delim || (t.split('\n')[0].includes(';') && !t.split('\n')[0].includes(',') ? ';' : ',');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === d) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const clean = rows.filter((r) => r.some((c) => c.trim())); if (!clean.length) die('CSV rỗng');
  const esc = (c) => String(c).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
  const w = Math.max(...clean.map((r) => r.length));
  const md = [`| ${Array.from({ length: w }, (_, i) => esc(clean[0][i] ?? '')).join(' | ')} |`, `|${' --- |'.repeat(w)}`, ...clean.slice(1).map((r) => `| ${Array.from({ length: w }, (_, i) => esc(r[i] ?? '')).join(' | ')} |`)].join('\n') + '\n';
  if (o.out) { wr(o.out, md); out(`✔ ${o.out} (${clean.length - 1} dòng)`); } else process.stdout.write(md);
};

C.ingest = (pos, o, root) => {
  const file = pos[0]; if (!file || !exists(file)) die('Thiếu/không thấy file .md');
  if (!exists(root)) die(`Chưa có kho. Chạy init trước.`);
  const cfg = loadCfg(root); const profiles = loadProfiles(root);
  const lines = toLines(rd(file));
  const scores = detectProfile(lines, profiles);
  const pname = !o.profile || o.profile === 'auto' ? scores[0].name : o.profile;
  const profile = profiles[pname]; if (!profile) die(`Không có profile "${pname}". Có: ${Object.keys(profiles).join(', ')}`);
  const meta = detectMeta(lines);
  const docId = slug(o.id || meta.number?.replace(/\//g, '-') || path.basename(file, path.extname(file)), 50);
  const group = (o.group || '').replace(/^\/|\/$/g, '');
  const reg = exists(regPath(root)) ? ensureIndex(root) : { docs: {} };
  if (reg.docs[docId] && !o.force) die(`Doc id "${docId}" đã tồn tại (${reg.docs[docId].path}). Văn bản mới thay thế → dùng id khác (vd. ${docId}-2026) hoặc cập nhật từng mục bằng update. --force để ghi đè (mất lịch sử!).`);
  const at = o.at || nowISO(cfg.tz);
  const built = profile.mode === 'table' ? buildTableContent(lines, profile, docId, at, cfg) : buildOutlineContent(lines, profile, docId, at);
  const parts = splitContent(built.content, +(o.split || cfg.splitLines));
  const counts = {}; built.nodes.forEach((n) => (counts[n.type] = (counts[n.type] || 0) + 1));
  out(`Profile: ${pname} (${scores.slice(0, 3).map((s) => s.name + '=' + s.score).join(', ')})`);
  out(`Doc id: ${docId} · Nhóm: ${group || '(gốc)'} · Mục: ${JSON.stringify(counts)} · ${parts.length} tệp`);
  if (!built.nodes.length) warn('Không nhận diện được cấu trúc nào — thử --profile khác, normalize trước, hoặc thêm tiêu đề #.');
  if (o.dryRun) { built.nodes.slice(0, 40).forEach((n) => out(`  ${n.id}  ${n.title || ''}`)); if (built.nodes.length > 40) out(`  … +${built.nodes.length - 40}`); return; }
  if (group) C.group([group], {}, root);
  const dir = path.join(root, ...group.split('/').filter(Boolean), docId);
  if (o.force && exists(dir)) fs.rmSync(dir, { recursive: true });
  const srcRel = `_sources/normalized/${docId}.md`;
  wr(path.join(root, srcRel), lines.join('\n'));
  let rawRel = '';
  if (o.raw && exists(o.raw)) { rawRel = `_sources/raw/${docId}${path.extname(o.raw)}`; fs.copyFileSync(o.raw, path.join(root, rawRel)); }
  const fm = { id: docId, title: o.title || meta.title || meta.h1 || path.basename(file, '.md'), doc_type: o.docType || meta.doc_type || '', number: o.number || meta.number || '', issuer: o.issuer || '', issued: o.issued || meta.issued || '', effective: o.effective || meta.effective || '', status: o.status || '', fidelity: o.fidelity || 'verbatim', profile: pname, tags: o.tags ? String(o.tags).split(',').map((x) => x.trim()) : [], desc: o.desc || '', source: srcRel, raw: rawRel, ingested: at };
  wr(path.join(dir, '_doc.md'), writeFM(fm, 'Ghi chú văn bản (tuỳ chọn). Sửa metadata ở front matter rồi chạy `kb index`.'));
  if (parts.length === 1) wr(path.join(dir, 'content.md'), parts[0].join('\n') + '\n');
  else parts.forEach((p, i) => wr(path.join(dir, `part-${String(i + 1).padStart(2, '0')}.md`), p.join('\n') + '\n'));
  logChange(root, cfg, 'ingest', `${docId} — ${fm.title} (${built.nodes.length} mục, profile ${pname})`);
  indexAll(root);
  out(`✔ ${rel(root, dir)}/INDEX.md`);
  if (fm.fidelity !== 'verbatim') out(`→ Độ trung thực "${fm.fidelity}": rút gọn nội dung dưới từng anchor (giữ nguyên dòng anchor), rồi chạy: seal ${docId}`);
};

C.index = (pos, o, root) => { indexAll(root); };

C.find = (pos, o, root) => {
  const reg = ensureIndex(root); const q = pos.join(' ').trim();
  const phrases = [...q.matchAll(/"([^"]+)"/g)].map((m) => fold(m[1]));
  const toks = fold(q.replace(/"[^"]+"/g, ' ')).split(/\s+/).filter((t) => t.length > 0);
  const terms = [...phrases, ...toks];
  const types = o.type ? new Set(String(o.type).split(',')) : null;
  const wh = o.where.map((w) => { const m = String(w).match(/^(.+?)(=|~|!=)(.*)$/); if (!m) die(`--where sai: ${w}`); return { k: fold(m[1].trim()), op: m[2], v: fold(m[3].trim()) }; });
  const res = [];
  for (const u of Object.values(reg.units)) {
    const d = reg.docs[u.doc];
    if (o.doc && u.doc !== o.doc) continue;
    if (o.group && !(d.group === o.group || d.group.startsWith(o.group + '/'))) continue;
    if (types && !types.has(u.type)) continue;
    if (o.since && (u.at || '') < o.since) continue;
    const vers = o.allVersions ? u.versions : [u.versions[u.versions.length - 1]];
    for (const r of vers) {
      const fields = u.type === 'record' || r.patch ? mergedFields(root, u, r.v) : {};
      const attrs = { status: r.status, type: u.type, id: u.id, doc: u.doc, v: String(r.v) };
      let ok = true;
      for (const w of wh) {
        const fk = Object.keys(fields).find((k) => fold(k) === w.k); const val = fold(fk ? fields[fk] : attrs[w.k] ?? '');
        if (w.op === '=' && val !== w.v) ok = false; if (w.op === '!=' && val === w.v) ok = false; if (w.op === '~' && !val.includes(w.v)) ok = false;
      }
      if (!ok) continue;
      const text = (r.patch ? Object.entries(fields).map(([k, v]) => `${k}: ${v}`) : ownLines(root, r)).join('\n');
      const T = fold(r.title || u.title), X = fold(text);
      let score = 0, hit = 0;
      for (const t of terms) { const th = T.split(t).length - 1, xh = X.split(t).length - 1; if (th || xh) hit++; score += th * 4 + Math.min(xh, 5); }
      if (terms.length && (o.any ? hit === 0 : hit < terms.length)) continue;
      if (terms.length > 1 && (X.includes(fold(q.replace(/"/g, ''))) || T.includes(fold(q.replace(/"/g, ''))))) score += 6;
      if (!terms.length) score = 1;
      if (r.status === 'repealed') score *= 0.5;
      let snip = '';
      if (terms.length && !o.noSnippet) { const flat = text.replace(/\s+/g, ' '); const ff = fold(flat); const p = ff.indexOf(terms[0]); if (p >= 0) snip = (p > 50 ? '…' : '') + flat.slice(Math.max(0, p - 50), p + 90) + '…'; }
      res.push({ id: u.id, v: r.v, type: u.type, title: r.title || u.title, doc: u.doc, at: day(r.at), status: r.status, loc: fmtSpans(r.spans), score: Math.round(score * 10) / 10, fields: Object.keys(fields).length ? fields : undefined, snip });
    }
  }
  res.sort((a, b) => b.score - a.score);
  const lim = +(o.limit || 10); const shown = res.slice(0, lim);
  if (o.json) return out(JSON.stringify(shown, null, 1));
  if (!shown.length) return out('Không có kết quả. Thử --any, bỏ bớt từ, hoặc tree để duyệt.');
  for (const r of shown) {
    out(`${String(r.score).padStart(5)}  ${r.id}${r.v > 1 ? ' v' + r.v : ''} [${r.type}${r.status !== 'current' ? '/' + r.status : ''}] ${r.title} — ${r.loc}`);
    if (o.fields && r.fields) out('       ' + Object.entries(r.fields).map(([k, v]) => `${k}: ${v}`).join(' | '));
    else if (r.snip) out('       ' + r.snip);
  }
  if (res.length > lim) out(`… còn ${res.length - lim} kết quả (--limit)`);
};

C.read = (pos, o, root) => {
  const reg = ensureIndex(root); const profiles = loadProfiles(root);
  const u = getUnit(reg, profiles, pos); const d = reg.docs[u.doc]; const cfg = loadCfg(root);
  if (o.history) {
    out(`# Lịch sử ${u.id} — ${u.title}`);
    u.versions.forEach((r) => out(`- v${r.v} · ghi ${r.at || '—'}${r.eff ? ' · hiệu lực ' + r.eff : ''} · ${r.status}${r.patch ? ' · vá trường' : ''}${r.src ? ' · nguồn: ' + r.src : ''}${r.note ? ' · ' + r.note : ''} · ${fmtSpans(r.spans)}`));
    return;
  }
  if (o.source) {
    const r = u.versions[0]; if (!d.source || !r.sl) die('Mục này không có liên kết dòng nguồn (sl).');
    const [a, b] = String(r.sl).split('-').map(Number); const L = toLines(rd(path.join(root, d.source)));
    out(`# Nguyên văn nguồn ${d.source} L${a}–${b || a}`); out(L.slice(a - 1, b || a).join('\n')); return;
  }
  const list = o.allVersions ? u.versions : [pickVersion(u, o)];
  if (!list[0]) die(`${u.id} chưa tồn tại tại ngày ${o.asof}`);
  const depth = o.depth === undefined ? Infinity : +o.depth;
  for (const r of list) {
    const { lines, hidden } = renderVersion(root, reg, u, r, o, depth);
    const head = `» ${u.id} · v${r.v}/${u.cur} · ghi ${day(r.at)}${r.eff ? ' · hiệu lực ' + r.eff : ''} · ${r.status}${d.fidelity !== 'verbatim' ? ' · ' + d.fidelity : ''} · ${d.title} · ${fmtSpans(r.spans)}`;
    out(head);
    if (r.status === 'repealed') out('⚠ MỤC NÀY ĐÃ BỊ BÃI BỎ' + (r.note ? ': ' + r.note : ''));
    let body = lines; while (body.length && !body[body.length - 1].trim()) body.pop(); while (body.length && !body[0].trim()) body.shift();
    const max = o.max === undefined ? cfg.readMax : +o.max;
    if (max > 0 && body.length > max) { out(body.slice(0, max).join('\n')); out(`… (còn ${body.length - max} dòng — dùng --depth 0/1 hoặc --max 0)`); }
    else out(body.join('\n'));
    if (hidden.length) { out(`\n[ẩn ${hidden.length} mục con — đọc tiếp bằng read <id>]`); hidden.slice(0, 30).forEach((c) => out(`  - ${c.id}  ${c.title}${c.cur > 1 ? ' ⟳v' + c.cur : ''}`)); if (hidden.length > 30) out(`  … +${hidden.length - 30} (xem: tree <id> --depth 2)`); }
    if (!o.v && !o.asof && !o.allVersions && list.length === 1) {
      const add = appendedDescendants(reg, u.id).filter(() => depth > 0);
      for (const a of add) { const ar = pickVersion(a, o); if (!ar) continue; out(`\n+ Bổ sung ${marker(a, ar)}`); out(renderVersion(root, reg, a, ar, o, depth - 1).lines.join('\n').trim()); }
    }
    if (u.versions.length > 1 && !o.allVersions) out(`\n(${u.versions.length} phiên bản — --history để xem lịch sử, --v N để xem bản cũ)`);
    if (list.length > 1) out('\n────────');
  }
};

C.tree = (pos, o, root) => {
  const reg = ensureIndex(root); const depth = +(o.depth ?? 2); const t = pos[0] || '';
  const showUnits = (ids, dep, ind) => { for (const id of ids) { const u = reg.units[id]; out(`${ind}${u.id}  ${u.title}${u.cur > 1 ? ' ⟳v' + u.cur : ''}${u.status !== 'current' ? ' [' + u.status + ']' : ''}${u.children.length && dep <= 1 ? ` (+${u.children.length})` : ''}`); if (dep > 1) showUnits(u.children, dep - 1, ind + '  '); } };
  if (reg.units[t]) { showUnits([t], depth + 1, ''); return; }
  if (reg.docs[t]) { out(`${t} — ${reg.docs[t].title}`); showUnits(reg.docs[t].roots, depth, '  '); return; }
  const showGroup = (g, ind, dep) => {
    for (const s of reg.groups.filter((x) => x.parent === g)) { out(`${ind}📁 ${s.path}  ${s.title}${s.desc ? ' — ' + s.desc : ''}`); if (dep > 1) showGroup(s.path, ind + '  ', dep - 1); }
    for (const d of Object.values(reg.docs).filter((x) => x.group === g)) out(`${ind}📄 ${d.id}  ${d.title} (${d.unitCount} mục)`);
  };
  if (t && !reg.groups.some((g) => g.path === t)) die(`Không thấy "${t}"`);
  showGroup(t, '', depth + 1);
};

function buildBlockLines(reg, profiles, u, text, at, o, mainAttrs) {
  const doc = reg.docs[u.doc]; const profile = profiles[doc.profile];
  const lines = text ? toLines(text) : [];
  const L = profile?.levels?.find((l) => l.type === mainAttrs.type);
  let nodes = [];
  if (lines.length && profile?.mode === 'outline' && L && !o.set?.length) {
    nodes = parseOutline(lines, profile, { docId: doc.id, seed: { id: mainAttrs.id, index: L.index, type: L.type, lvl: L.index + 1 }, minLevel: L.index, tail: false });
  }
  const byLine = new Map(nodes.map((n) => [n.line, n]));
  const block = ['', '<!-- @kb-break -->', anchorLine(mainAttrs)];
  lines.forEach((l, i) => {
    const n = byLine.get(i);
    if (n) { const ex = reg.units[n.id]; block.push(anchorLine({ id: n.id, type: n.type, lvl: n.lvl, v: ex ? ex.versions[ex.versions.length - 1].v + 1 : 1, at, eff: mainAttrs.eff, title: n.title, parent: ex ? undefined : n.parent })); }
    block.push(l);
  });
  return { block, nodes };
}
function appendBlock(root, fileRel, block) {
  const f = path.join(root, fileRel); let t = rd(f);
  if (!toLines(t).some((l) => BREAK_RE.test(l))) t = t.replace(/\n*$/, '\n') + '\n<!-- @kb-break -->\n' + UPDATES_HEADING + '\n';
  t = t.replace(/\n*$/, '\n') + block.join('\n') + '\n';
  fs.writeFileSync(f, t);
}
function setLines(o, title) { const L = [`### ${title}`]; for (const s of o.set) { const m = String(s).match(/^(.+?)=(.*)$/); if (!m) die(`--set sai: ${s} (dạng "Trường=giá trị")`); L.push(`- **${m[1].trim()}**: ${m[2].trim()}`); } return L.join('\n'); }

C.update = (pos, o, root) => {
  const reg = ensureIndex(root); const profiles = loadProfiles(root); const cfg = loadCfg(root);
  const u = getUnit(reg, profiles, pos);
  let text = o.text !== undefined ? String(o.text) : o.file ? rd(o.file) : null;
  if (o.set.length) text = setLines(o, u.title);
  if (text === null && !o.status) die('Cần --text, --file, --set hoặc --status');
  if (text === null && o.status === 'repealed') text = `_(Bãi bỏ${o.src ? ' theo ' + o.src : ''}${o.note ? ': ' + o.note : ''})_`;
  if (text === null) text = `_(Đổi trạng thái → ${o.status}${o.note ? ': ' + o.note : ''})_`;
  const last = u.versions[u.versions.length - 1]; const at = o.at || nowISO(cfg.tz);
  const userText = (o.text !== undefined || o.file) && !o.set.length;
  const newTitle = o.title || (userText ? cleanTitle(text.split('\n').find((l) => l.trim()) || '') : '') || u.title;
  const attrs = { id: u.id, type: u.type, lvl: u.lvl, v: last.v + 1, at, eff: o.eff, status: o.status || 'current', patch: o.set.length ? 1 : undefined, title: newTitle, src: o.src, note: o.note };
  const target = u.versions[0].spans[u.versions[0].spans.length - 1]?.file || u.versions[0].file;
  const { block, nodes } = buildBlockLines(reg, profiles, u, text, at, o, attrs);
  if (o.dryRun) return out(block.join('\n'));
  appendBlock(root, target, block);
  logChange(root, cfg, 'update', `${u.id} v${attrs.v}${o.status ? ' [' + o.status + ']' : ''}${o.note ? ' — ' + o.note : ''}${nodes.length ? ` (+${nodes.length} mục con)` : ''}`);
  indexAll(root, { quiet: true });
  out(`✔ ${u.id} → v${attrs.v} (ghi nối vào ${target}; nội dung cũ giữ nguyên)`);
};

C.add = (pos, o, root) => {
  const reg = ensureIndex(root); const profiles = loadProfiles(root); const cfg = loadCfg(root);
  const parent = o.parent ? reg.units[o.parent] || die(`Không có parent ${o.parent}`) : null;
  const docId = parent ? parent.doc : o.doc; const doc = reg.docs[docId] || die('Cần --parent <id> hoặc --doc <doc-id> hợp lệ');
  const profile = profiles[doc.profile] || {};
  let text = o.text !== undefined ? String(o.text) : o.file ? rd(o.file) : null;
  const L = o.type ? profile.levels?.find((l) => l.type === o.type) : null;
  let id = o.id ? (String(o.id).includes('/') ? o.id : `${docId}/${slug(o.id)}`) : null;
  if (!id && L && o.num !== undefined) id = `${L.flat || !parent ? docId : parent.id}/${numToSeg(L, o.num)}`;
  const setVal = (pats) => { for (const s of o.set) { const k = fold(String(s).split('=')[0].trim()); if ((pats || []).some((p) => new RegExp(p).test(k))) return String(s).split('=').slice(1).join('=').trim(); } return ''; };
  const title = o.title || (o.set.length ? [setVal(profile.idColumns), setVal(profile.titleColumns)].filter(Boolean).join(' — ') || String(o.set[0]).split('=').slice(1).join('=').trim() : '') || cleanTitle((text || '').split('\n').find((l) => l.trim()) || 'Mục bổ sung');
  if (!id) id = `${parent ? parent.id : docId}/${slug(title, 40)}`;
  if (reg.units[id]) die(`Id ${id} đã tồn tại → dùng update`);
  if (o.set.length) text = setLines(o, title);
  if (text === null) die('Cần --text, --file hoặc --set');
  const type = o.type || (profile.mode === 'table' ? 'record' : parent ? 'section' : 'section');
  const lvl = L ? L.index + 1 : profile.mode === 'table' ? 3 : parent ? Math.min(parent.lvl + 1, LEAF_LVL - 1) : 1;
  const at = o.at || nowISO(cfg.tz);
  const attrs = { id, type, lvl, v: 1, at, eff: o.eff, status: 'current', parent: parent?.id, title, src: o.src, note: o.note };
  const fake = { id, doc: docId, versions: [] };
  const { block } = buildBlockLines(reg, profiles, fake, text, at, o, attrs);
  if (o.dryRun) return out(block.join('\n'));
  const target = parent ? parent.versions[0].spans[parent.versions[0].spans.length - 1].file : doc.files[doc.files.length - 1];
  appendBlock(root, target, block);
  logChange(root, cfg, 'add', `${id}${o.note ? ' — ' + o.note : ''}`);
  indexAll(root, { quiet: true });
  out(`✔ Thêm ${id} vào ${target}`);
};

C.seal = (pos, o, root) => {
  const reg = indexAll(root, { quiet: true }); const docId = pos[0]; if (!reg.docs[docId]) die('Thiếu/không có doc id');
  const lf = path.join(root, '_meta', 'ledger.json'); const ledger = JSON.parse(rd(lf)); let n = 0;
  for (const u of Object.values(reg.units)) if (u.doc === docId) for (const r of u.versions) { ledger[`${u.id}@${r.v}`] = r.hash; n++; }
  wr(lf, JSON.stringify(ledger)); logChange(root, loadCfg(root), 'seal', `${docId} (${n} phiên bản)`); indexAll(root, { quiet: true });
  out(`✔ Đã niêm phong ${n} phiên bản của ${docId}`);
};

C.verify = (pos, o, root) => {
  const reg = indexAll(root, { quiet: true }); const cfg = loadCfg(root); let bad = 0;
  reg.problems.forEach((p) => { bad++; warn(p); });
  reg.violations.forEach((v) => { bad++; warn('APPEND-ONLY: ' + v); });
  for (const u of Object.values(reg.units)) u.versions.forEach((r, i) => { if (r.v !== i + 1) { bad++; warn(`${u.id}: phiên bản không liên tục (${u.versions.map((x) => x.v).join(',')})`); } });
  for (const d of Object.values(reg.docs)) {
    for (const f of d.files) { const n = fileLines(root, f).length; if (n > cfg.splitLines * 2) warn(`${f}: ${n} dòng (lớn) — cân nhắc ingest lại với --split`); }
    if (d.source && !exists(path.join(root, d.source))) { bad++; warn(`${d.id}: thiếu file nguồn ${d.source}`); }
  }
  out(bad ? `✖ ${bad} vấn đề` : `✔ OK — ${Object.keys(reg.units).length} mục hợp lệ`);
  if (bad) process.exitCode = 1;
};

C.stats = (pos, o, root) => {
  const reg = ensureIndex(root); const byType = {}; let vers = 0;
  for (const u of Object.values(reg.units)) { byType[u.type] = (byType[u.type] || 0) + 1; vers += u.versions.length; }
  out(`Nhóm: ${reg.groups.length} · Văn bản: ${Object.keys(reg.docs).length} · Mục: ${Object.keys(reg.units).length} · Phiên bản: ${vers}`);
  out('Theo loại: ' + Object.entries(byType).map(([k, v]) => `${k}=${v}`).join(', '));
  for (const d of Object.values(reg.docs)) out(`  ${d.id.padEnd(28)} ${String(d.unitCount).padStart(5)} mục ${String(d.lines).padStart(6)} dòng  ${d.profile}/${d.fidelity}  ${d.path}`);
};

C.backup = (pos, o, root) => {
  const stamp = nowISO(loadCfg(root).tz).slice(0, 16).replace(/[-:T]/g, '').replace(/(\d{8})(\d{4})/, '$1-$2');
  const dest = path.resolve(o.out || path.join(path.dirname(root), `${path.basename(root)}-backups`, stamp));
  fs.cpSync(root, dest, { recursive: true, filter: (s) => !s.split(path.sep).includes('_backups') });
  out(`✔ Sao lưu → ${dest}`);
};
C.cite = (pos, o, root) => { const reg = ensureIndex(root); const r = resolveCitation(reg, loadProfiles(root), pos[0], pos.slice(1).join(' ')); out(r && reg.units[r] ? r : `(không có) ${r || ''}`); };

// ───────────────────────── main
process.stdout.on('error', (e) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
const { pos, o } = parseArgs(process.argv.slice(2));
const cmd = pos.shift() || 'help';
if (!C[cmd]) die(`Lệnh không rõ: ${cmd}. Xem: node kb.mjs help`);
const root = resolveRoot(o);
try { C[cmd](pos, o, root); } catch (e) { die(e.stack || e.message); }

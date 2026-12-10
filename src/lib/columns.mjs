import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_KINDS = new Set(['読み物', 'データ']);

// コーナーは「データ」（SEO全振り）と「読み物コラム」の2つ（12/10 石田さん）。旧「出来事」は読み物に入れる。
export function normalizeKind(raw) {
  const t = String(raw || '').trim();
  if (!t) return '';
  return /読み物|出来事/.test(t) ? '読み物' : (t.includes('データ') ? 'データ' : t);
}

export function cornerName(kind) {
  return kind === '読み物' ? '読み物コラム' : kind === 'データ' ? 'データ' : kind;
}
const DEFAULT_CTA_HEADING = 'もっと深く知りたい人へ';
const DEFAULT_CTA_LEAD = '競輪ドラゴンでは、レジェンドたちと毎晩21:30から競輪を語る配信を続けています。まずは無料の公式LINEで配信の案内を受け取ってみてください。';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeHref(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {
    return null;
  }
  return null;
}

function renderInline(text) {
  // Tokenize markdown links [label](url), bare https URLs, and **bold** safely.
  const tokens = [];
  let source = String(text);
  source = source.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const href = safeHref(url);
    const id = `\u0000T${tokens.length}\u0000`;
    if (href) {
      const external = /^https?:\/\//i.test(href);
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      tokens.push(`<a href="${escapeHtml(href)}"${attrs}>${escapeHtml(label)}</a>`);
    } else {
      tokens.push(escapeHtml(label));
    }
    return id;
  });
  source = source.replace(/(https?:\/\/[^\s<>「」『』（）()、。]+)/g, (url) => {
    const href = safeHref(url);
    const id = `\u0000T${tokens.length}\u0000`;
    if (href) {
      tokens.push(`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(href)}</a>`);
    } else {
      tokens.push(escapeHtml(url));
    }
    return id;
  });
  let escaped = escapeHtml(source);
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return escaped.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.replaceAll('\\|', '|').trim());
}

function isTableSeparator(line) {
  if (!line || !line.includes('|')) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function renderMarkdown(markdown) {
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (/^---+\s*$/.test(line.trim())) {
      html.push('<hr/>');
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{2,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    // GFM table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thead = '<thead><tr>' + headers.map((h) => `<th scope="col">${renderInline(h)}</th>`).join('') + '</tr></thead>';
      const tbody = '<tbody>' + rows.map((r) => '<tr>' + r.map((c) => `<td>${renderInline(c)}</td>`).join('') + '</tr>').join('') + '</tbody>';
      html.push(`<div class="column-table-wrap"><table class="column-table">${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^[-*]\s+/, '').trim())}</li>`);
        i += 1;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\d+\.\s+/, '').trim())}</li>`);
        i += 1;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      html.push(`<blockquote><p>${qLines.map((l) => renderInline(l)).join('<br/>')}</p></blockquote>`);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^---+\s*$/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i += 1;
    }

    // Highlight "**この記事の答え**" callout block for AIO/readability
    if (para[0] === '**この記事の答え**' && para.length > 1) {
      const body = para.slice(1).map((l) => renderInline(l)).join('<br/>');
      html.push(`<aside class="column-answer" aria-label="この記事の答え"><p class="column-answer-label">この記事の答え</p><p>${body}</p></aside>`);
    } else {
      html.push(`<p>${para.map((l) => renderInline(l)).join('<br/>')}</p>`);
    }
  }

  return html.join('\n');
}

export function parseFrontmatter(raw) {
  const normalized = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) throw new Error('Column markdown must start with --- frontmatter ---');
  const meta = {};
  let currentListKey = null;
  for (const rawLine of match[1].split('\n')) {
    if (!rawLine.trim()) continue;
    const listItem = rawLine.match(/^\s+-\s+(.*)$/);
    if (listItem && currentListKey) {
      if (!Array.isArray(meta[currentListKey])) meta[currentListKey] = [];
      meta[currentListKey].push(listItem[1].trim());
      continue;
    }
    const kv = rawLine.match(/^([^:]+):(.*)$/);
    if (!kv) continue;
    const key = kv[1].trim();
    const val = kv[2].trim();
    if (!val) {
      meta[key] = '';
      currentListKey = key;
    } else {
      meta[key] = val;
      currentListKey = null;
    }
  }
  return { meta, body: match[2].trim() };
}

export function parseColumnMarkdown(rawText, filename) {
  const base = path.basename(filename, '.md');
  const nameMatch = base.match(/^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  const fileDate = nameMatch ? nameMatch[1] : '';
  const derivedSlug = nameMatch ? nameMatch[2] : base;

  const { meta, body } = parseFrontmatter(rawText);
  const slug = (typeof meta.slug === 'string' && meta.slug.trim()) ? meta.slug.trim() : derivedSlug;
  const kind = normalizeKind(meta['コーナー'] || meta['種類']);
  const title = String(meta['題'] || '').trim();
  const description = String(meta['説明文'] || '').trim();
  const keywords = String(meta['狙う言葉'] || '').trim();
  const publishedAt = String(meta['公開日'] || '').trim();
  const updatedAt = String(meta['更新日'] || '').trim();
  const author = String(meta['書いた人'] || '').trim();
  const reviewer = String(meta['確かめた人'] || '').trim();
  const ctaHeading = String(meta['案内見出し'] || '').trim() || DEFAULT_CTA_HEADING;
  const ctaLead = String(meta['案内文'] || '').trim() || DEFAULT_CTA_LEAD;
  const rawSources = meta['出どころ'];
  const sources = Array.isArray(rawSources)
    ? rawSources
    : (typeof rawSources === 'string' && rawSources.trim() ? [rawSources.trim()] : []);

  // Remove leading `# ...` H1 line from markdown body because the page template renders <h1>.
  const bodyWithoutH1 = body.replace(/^#\s+[^\n]+\n+/, '').trim();
  const bodyHtml = renderMarkdown(bodyWithoutH1);
  const datePublishedIso = publishedAt || updatedAt || fileDate;
  const dateModifiedIso = updatedAt || publishedAt || fileDate;

  return {
    filename: path.basename(filename),
    fileDate,
    slug,
    kind,
    title,
    description,
    keywords,
    publishedAt,
    updatedAt,
    datePublishedIso,
    dateModifiedIso,
    author,
    reviewer,
    ctaHeading,
    ctaLead,
    sources,
    bodyMarkdown: bodyWithoutH1,
    bodyHtml,
  };
}

export function sortColumns(columns) {
  return [...columns].sort((a, b) => {
    const da = a.publishedAt || a.updatedAt || a.fileDate || '';
    const db = b.publishedAt || b.updatedAt || b.fileDate || '';
    if (db !== da) return db.localeCompare(da);
    return a.slug.localeCompare(b.slug);
  });
}

function keywordSet(column) {
  return new Set(
    String(column.keywords || '')
      .split(/[／\/\s、,]+/)
      .map((w) => w.trim())
      .filter((w) => w && w !== '競輪'),
  );
}

// 記事の下に出す「あわせて読みたい」。狙う言葉が重なる記事 → 同じ種類 → 新しい順。
export function relatedColumns(column, all, limit = 3) {
  const mine = keywordSet(column);
  return sortColumns(all.filter((c) => c.slug !== column.slug))
    .map((c, order) => {
      let shared = 0;
      for (const w of keywordSet(c)) if (mine.has(w)) shared += 1;
      const score = shared * 2 + (c.kind === column.kind ? 1 : 0);
      return { c, score, order };
    })
    .sort((a, b) => (b.score - a.score) || (a.order - b.order))
    .slice(0, limit)
    .map(({ c }) => c);
}

export function loadColumnsFromDir(dataDir = 'src/data') {
  const dir = path.join(path.resolve(dataDir), 'columns');
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  return sortColumns(
    files.map((file) => parseColumnMarkdown(fs.readFileSync(path.join(dir, file), 'utf8'), file))
  );
}

export { ALLOWED_KINDS };

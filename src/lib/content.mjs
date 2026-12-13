import fs from 'node:fs';
import path from 'node:path';
import { loadColumnsFromDir, sortColumns } from './columns.mjs';

export function assembleContent({ site, topics, faq, archives, columns = [] }) {
  const first=t=>t.sessions?.[0]?.day || t.sessions?.[0]?.startsAt || '';
  topics = [...topics].sort((a,b)=>String(first(a)).localeCompare(String(first(b))));
  const sortedColumns = sortColumns(columns);
  return {
    site,
    topics,
    faq,
    archives,
    columns: sortedColumns,
    newsColumns: sortedColumns.filter((c) => c.kind === '読み物'),
    dataColumns: sortedColumns.filter((c) => c.kind === 'データ'),
    featured: topics.filter((t) => t.featuredOrder !== null).sort((a, b) => a.featuredOrder - b.featuredOrder),
    months: [...new Set(topics.flatMap(t=>(Array.isArray(t.sessions)?t.sessions:[]).map(s=>String(s.day||s.startsAt||'').slice(0,7)).filter(Boolean)))].sort(),
    categories: [...new Set(topics.map((t) => t.category))],
  };
}

export function loadContent(directory = 'src/data') {
  const data = path.resolve(directory);
  const read = (file) => JSON.parse(fs.readFileSync(path.join(data, file), 'utf8'));
  return assembleContent({
    site: read('site.json'),
    faq: read('faq.json'),
    archives: read('archives.json'),
    topics: fs.readdirSync(path.join(data, 'topics')).filter((x) => x.endsWith('.json')).map((file) => read('topics/' + file)),
    columns: loadColumnsFromDir(data),
  });
}

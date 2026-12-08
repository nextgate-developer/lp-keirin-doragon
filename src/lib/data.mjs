import { assembleContent, loadContent } from './content.mjs';
import { parseColumnMarkdown } from './columns.mjs';
// Eager imports let Astro watch JSON/Markdown edits and refresh the local preview.
const files = import.meta.glob('../data/**/*.json', { eager: true, import: 'default' });
const columnFiles = import.meta.glob('../data/columns/*.md', { eager: true, query: '?raw', import: 'default' });
const content = process.env.KD_DATA_DIR
  ? loadContent(process.env.KD_DATA_DIR)
  : assembleContent({
      site: files['../data/site.json'],
      faq: files['../data/faq.json'],
      archives: files['../data/archives.json'],
      topics: Object.entries(files)
        .filter(([name]) => name.startsWith('../data/topics/'))
        .map(([, value]) => value),
      columns: Object.entries(columnFiles).map(([name, raw]) => parseColumnMarkdown(raw, name)),
    });
export const { site, topics, faq, archives, columns, newsColumns, dataColumns, featured, months, categories } = content;

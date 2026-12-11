// Emits dist/rss.xml at build time: an RSS 2.0 feed of published articles.
// Social schedulers (e.g. SocialPilot) poll this to auto-share new posts.
// Runs after prerender, alongside the sitemap.

import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { writeFile, stat } from 'node:fs/promises'
import { loadArticles } from './articles.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DIST_DIR = resolve(__dirname, '..', 'dist')
const PUBLIC_DIR = resolve(__dirname, '..', 'public')
const SITE_URL = 'https://www.midwestinfra.biz'
const FEED_URL = `${SITE_URL}/rss.xml`
const MAX_ITEMS = 50

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// YAML single-quoted strings escape an apostrophe as '' — undo that.
const cleanText = (s) => String(s || '').replace(/''/g, "'").trim()

// Articles carry a date only; publish them at noon Eastern so the
// date never shifts a day in other time zones.
const toRfc822 = (date) => new Date(`${date}T12:00:00-05:00`).toUTCString()

const absolute = (path) => (path.startsWith('http') ? path : `${SITE_URL}${path}`)

function mimeFor(path) {
  const ext = path.split('.').pop().toLowerCase()
  return { png: 'image/png', webp: 'image/webp', gif: 'image/gif' }[ext] || 'image/jpeg'
}

// RSS enclosures should state the file size; read it from public/.
async function sizeOf(path) {
  if (path.startsWith('http')) return 0
  try {
    return (await stat(join(PUBLIC_DIR, decodeURI(path)))).size
  } catch {
    return 0
  }
}

function itemBlock(a, imageSize) {
  const link = `${SITE_URL}/articles/${a.slug}/`
  const image = a.image
    ? `
      <media:content url="${escapeXml(absolute(a.image))}" medium="image" type="${mimeFor(a.image)}" />
      <enclosure url="${escapeXml(absolute(a.image))}" length="${imageSize}" type="${mimeFor(a.image)}" />`
    : ''
  return `    <item>
      <title>${escapeXml(cleanText(a.title))}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${toRfc822(a.date)}</pubDate>
      <category>${escapeXml(a.category)}</category>
      <description>${escapeXml(cleanText(a.excerpt))}</description>${image}
    </item>`
}

async function main() {
  const articles = (await loadArticles()).filter((a) => a.date).slice(0, MAX_ITEMS)

  const items = await Promise.all(
    articles.map(async (a) => itemBlock(a, a.image ? await sizeOf(a.image) : 0))
  )

  const lastBuild = articles.length ? toRfc822(articles[0].date) : new Date().toUTCString()

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Midwest Infra — Articles</title>
    <link>${SITE_URL}/articles/</link>
    <atom:link href="${FEED_URL}" rel="self" type="application/rss+xml" />
    <description>Insights on trenchless infrastructure rehabilitation, SprayROQ spray-applied structural lining, high-pressure sewer jetting, and hydrovac excavation for Michigan municipalities, MDOT, and county road commissions.</description>
    <language>en-us</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
    <image>
      <url>${SITE_URL}/icon-512.png</url>
      <title>Midwest Infra — Articles</title>
      <link>${SITE_URL}/articles/</link>
    </image>
${items.join('\n')}
  </channel>
</rss>
`

  await writeFile(join(DIST_DIR, 'rss.xml'), xml, 'utf8')
  console.log(`\nRSS feed written to dist/rss.xml (${articles.length} items)\n`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

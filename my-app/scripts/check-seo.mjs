// Run against a local production build or pass https://www.vintranordic.com after deployment.
import assert from 'node:assert/strict'
import { load } from 'cheerio'

const origin = 'https://www.vintranordic.com'
const base = process.argv[2] || 'http://localhost:3000'
const brand = 'Vintra Nordic'

async function get(path, status = 200) {
  const response = await fetch(new URL(path, base), {
    redirect: 'manual',
    headers: { 'User-Agent': 'Googlebot' },
    signal: AbortSignal.timeout(15_000),
  })
  assert.equal(response.status, status, path)
  return response
}

const robots = await (await get('/robots.txt')).text()
assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'))
assert.doesNotMatch(robots, /vercel\.app|Disallow: *\/cookies/i)
const sitemap = load(await (await get('/sitemap.xml')).text(), { xml: true })
const urls = sitemap('loc').map((_, node) => sitemap(node).text()).get()
assert.ok(urls.includes(origin + '/'))
assert.ok(!urls.includes(origin + '/cookies'))
for (const url of [...urls, origin + '/cookies']) {
  const { pathname } = new URL(url)
  assert.equal(new URL(url).origin, origin)
  const response = await get(pathname)
  const $ = load(await response.text())
  const canonical = $('link[rel="canonical"]')
  assert.equal(canonical.length, 1, pathname)
  assert.equal(new URL(canonical.attr('href')).href, url)
  assert.equal(new URL($('meta[property="og:url"]').attr('content')).href, url)
  assert.equal($('meta[property="og:site_name"]').attr('content'), brand)
  const directives = [
    response.headers.get('x-robots-tag'),
    $('meta[name="robots"]').attr('content'),
    $('meta[name="googlebot"]').attr('content'),
  ].join(' ')
  assert.equal(/noindex/i.test(directives), pathname === '/cookies', pathname)
  if (pathname === '/') {
    assert.ok($('title').text().startsWith(brand))
    assert.ok($('main').text().includes(brand))
    assert.equal($('main').attr('lang'), 'no')
    const graph = $('script[type="application/ld+json"]').toArray().flatMap(node => {
      const data = JSON.parse($(node).text())
      return data['@graph'] || [data]
    })
    for (const type of ['Organization', 'WebSite']) {
      const entries = graph.filter(entry => entry['@type'] === type)
      assert.equal(entries.length, 1, type)
      assert.equal(entries[0].name, brand)
      assert.equal(new URL(entries[0].url).href, url)
    }
  }
  console.log(pathname, $('title').text(), directives.trim())
}
const redirect = await get('/landings/main', 308)
assert.equal(new URL(redirect.headers.get('location'), base).pathname, '/')

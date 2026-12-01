// Run with Node and Puppeteer. Set PUPPETEER_EXECUTABLE_PATH to use a system browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer');
const root = path.resolve(__dirname, '..');
const routes = ['handle-an-incident', 'team-workflow', 'compare-professional-help'];
const legacy = ['review-disputes', 'manage-reviews', 'featured-guides', 'industry-guides', 'tools-and-answers', 'research', 'topic-map'];
const types = { '.html':'text/html;charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.webp':'image/webp', '.svg':'image/svg+xml', '.txt':'text/plain;charset=utf-8' };

const server = http.createServer((req, res) => {
  if (req.method !== 'GET') return res.writeHead(405).end();
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream'}).end(data);
  });
});

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const systemChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  let browser;
  try {
    browser = await puppeteer.launch({headless:true, executablePath:process.env.PUPPETEER_EXECUTABLE_PATH || (fs.existsSync(systemChrome) ? systemChrome : undefined)});
    const page = await browser.newPage();
    const errors = [], writes = [];
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (request.method() !== 'GET') writes.push(request.method());
      if (request.method() === 'GET' && request.url().startsWith(base)) return request.continue();
      return request.abort();
    });
    page.on('pageerror', err => errors.push(err.message));
    async function open(url) {
      const response = await page.goto(new URL(url, base).href);
      if (response) assert.equal(response.status(), 200, url);
    }
    async function fits(label) {
      await page.waitForFunction(() => document.readyState === 'complete');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), label + ' overflows');
    }
    async function follow(scope, href) {
      const link = scope + ' a[href="' + href + '"]';
      await page.focus(link);
      await page.keyboard.press('Enter');
      await page.waitForFunction(expected => location.href === expected, {}, new URL(href, page.url()).href);
    }

    for (const width of [320, 390, 1280]) {
      await page.setViewport({width, height:850});
      await open('blog.html');
      const original = await page.$$eval('[data-blog-group] .card', cards => cards.filter(c => c.getClientRects().length).length);
      assert.ok(original > 0);
      for (const id of [...routes, ...legacy]) assert.ok(await page.$('#' + id), 'Missing anchor ' + id);
      for (const id of routes) await follow('.playbook-routes', '#' + id);
      await fits('Playbook at ' + width);

      const search = '#article-search';
      await page.type(search, 'viral');
      assert.match(await page.$eval('#article-status', e => e.textContent), /found/);
      assert.ok(await page.$eval('#handle-an-incident a[href="google-review-bombing-after-social-media-post.html"]', a => a.getClientRects().length));
      await page.$eval(search, n => { n.value = 'zz-no-matching-guide-zz'; n.dispatchEvent(new Event('input', {bubbles:true})); });
      assert.match(await page.$eval('#article-status', e => e.textContent), /no articles found/i);
      await follow('.playbook-routes', '#handle-an-incident');
      assert.equal(await page.$eval(search, e => e.value), '');
      assert.equal(await page.$$eval('[data-blog-group] .card', cards => cards.filter(c => c.getClientRects().length).length), original);

      await follow('#handle-an-incident', 'google-review-bombing-after-social-media-post.html');
      await follow('main', '#case-file');
      const worksheet = await page.$eval('a[download][href$=".txt"]', a => a.href);
      assert.ok(worksheet.startsWith(base));
      const text = await page.evaluate(async url => {
        const response = await fetch(url);
        if (!response.ok) throw Error('Worksheet unavailable');
        return response.text();
      }, worksheet);
      assert.match(text, /shift handoff/i);
      await fits('Incident worksheet at ' + width);

      await open('blog.html#team-workflow');
      await follow('#team-workflow', 'respond-to-google-reviews.html#branch-handoff');
      assert.ok(await page.$eval('#branch-handoff', el => el.textContent.trim()));
      await fits('Branch handoff at ' + width);
      await open('google-review-calculator.html#calculator');
      assert.ok(await page.$eval('#calculatorPolicyHelp', elem => elem.hidden));
      await page.$eval('#ratingCalculator', form => form.requestSubmit());
      await page.waitForSelector('#calculatorPolicyHelp:not([hidden])');
      assert.equal(await page.$eval('#calculatorPolicyHelp a', a => a.getAttribute('href')), 'get-more-google-reviews.html#system');
      await open('blog.html#compare-professional-help');
      await follow('#compare-professional-help', 'paid-google-review-removal.html');
      assert.ok(await page.$('main a[href="/#assessment"]'));
      assert.ok(await page.$('main a[href="google-review-removal-cost-canada.html#fee-calculator"]'));
      await follow('main', 'confirm-google-review-removal-before-payment.html#record');
      await fits('Success-fee verification at ' + width);
    }
    await page.setJavaScriptEnabled(false);
    await open('blog.html');
    assert.ok(await page.$eval('[role="search"]', elem => elem.hidden));
    for (const id of routes) {
      await follow('.playbook-routes', '#' + id);
      assert.ok(await page.$eval('#' + id + ' .card a', a => a.getClientRects().length > 0));
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
    console.log('PASS: three Playbook routes, legacy anchors, search/reset, keyboard, worksheet download response, team handoff, commercial and calculator links, no-JS access and 320/390/1280px overflow checks.');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
run().catch(err => { console.error(err); process.exitCode=1; });

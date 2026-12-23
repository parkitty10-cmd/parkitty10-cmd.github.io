import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build, isMeal, selectFood, selectNew, matchesRegion, cachedJsonReader, escapeHtml, jsonLd,
  renderRegion, renderJoy, renderFrame, siteConfig, STYLE, REGIONS, BAP_REGIONS, BAP_DIR, NEW_DIR, loadData, refreshBap, checkNewDate, koreaToday, remoteJson, mapLimit } from './build.mjs';

function fixture() {
  const date = '2026-12-23';
  const sizes = [0, 1, 10, 12];
  const bap = { date: '2026-09-30', regions: [...REGIONS, ...BAP_REGIONS].map((r, i) => ({ slug: r.slug,
    shops: Array.from({ length: sizes[i % sizes.length] }, (_, j) => ({
      category: 'food', name: `식당 ${j}`, address: '동네 주소', menus: [{ name: '국밥', price: 7000 - j * 100 }],
    })) })) };
  const index = { updated: date, areas: REGIONS.flatMap(r => [0, 1].map(() => ({ sido: r.sido, sigungu: r.district, file: r.slug }))) };
  const files = new Map(REGIONS.map((r, i) => [`${r.slug}.json`, { shops: Array.from({ length: sizes[i % sizes.length] }, (_, j) => ({
    name: `가게 ${j}`, type: '식당', address: '동네 주소', licensed: `2026-12-${String(23 - j).padStart(2, '0')}`,
  })).reverse() }]));
  // 필요 없는 지역 파일은 읽지 않아야 한다.
  index.areas.push({ sido: '다른도', sigungu: '다른시', file: 'unused' });
  const calls = [];
  const options = { now: new Date(`${date}T00:00:00Z`), newDataUrl: 'https://data.example/data/',
    readJson: async () => structuredClone(bap), download: async url => {
      const name = new URL(url).pathname.split('/').at(-1);
      calls.push(name);
      if (name === 'index.json') return structuredClone(index);
      if (!files.has(name)) throw new Error('파일 없음');
      return structuredClone(files.get(name));
    } };
  return { bap, index, files, calls, options };
}

const joyCards = [
  ['아침', '제일 좋아하는 컵 꺼내기', '아껴 둔 컵에 물이든 커피든 담아 마셔요.'],
  ['아침', '창밖에서 움직이는 것 세 개 찾기', '새, 버스, 구름. 무엇이든 좋아요.'],
  ['아침', '오늘 하루에 제목 붙이기', '"조용한 역습" 같은 영화 제목이면 더 좋아요.'],
  ['낮', '처음 듣는 나라의 노래 한 곡 듣기', '가 보지 않은 나라 이름으로 검색해요.'],
  ['낮', '영수증 뒷면에 낙서하기', '앞에 있는 물건을 선 하나로 그려 봐요.'],
  ['낮', '구름에서 동물 하나 찾기', '우기면 다 동물이에요.'],
  ['저녁', '저녁 한 그릇을 예쁘게 담아 보기', '라면도 좋은 그릇에 담으면 달라져요.'],
  ['저녁', '집 안 물건 하나에 이름 지어 주기', '내일부터 그 이름으로 불러요.'],
  ['밤', '불 끄고 노래 한 곡만 듣기', '다른 것은 하지 않고 끝까지 들어요.'],
  ['밤', '오늘을 세 낱말로 적기', '설명 없이 낱말만 남겨요.'],
];

function verifyFrame(html) {
  assert.ok(html.includes('<body class="frame">'));
  assert.ok(html.includes('<h1>액자 크기 고르는 법: A4·A3·50×70, 우리 집 벽에 맞춰 보기</h1>'));
  assert.ok(html.includes('<caption>크기별 가로·세로와 넓이</caption>'));
  const table = html.match(/<table class="frame-sizes">([\s\S]*?)<\/table>/)[1];
  const rows = [...table.matchAll(/<tr><th scope="row">([^<]+)<\/th><td>([\d.]+)<\/td><td>([\d.]+)<\/td><td>([\d.]+)<br><span>(약 )?([\d.]+)배<\/span><\/td><\/tr>/g)];
  const expected = [['A4', 21, 29.7, 623.7, 1], ['A3', 29.7, 42, 1247.4, 2], ['40×50', 40, 50, 2000, 3.21], ['50×70', 50, 70, 3500, 5.61], ['60×90', 60, 90, 5400, 8.66]];
  assert.equal(rows.length, 5);
  assert.equal((table.match(/<th scope="col">/g) ?? []).length, 4);
  for (const [i, row] of rows.entries()) {
    const [, name, width, height, area, approximate, ratio] = row;
    assert.deepEqual([name, +width, +height, +area, +ratio], expected[i]);
    assert.equal(+area, Math.round(+width * +height * 10) / 10);
    assert.equal(+ratio, Number((+width * +height / (21 * 29.7)).toFixed(2)));
    assert.equal(Boolean(approximate), i >= 2);
  }
  const buttons = [...html.matchAll(/<a class="toss" href="([^"]*)">([^<]*)<\/a>/g)];
  assert.deepEqual(buttons.map(m => m.slice(1)), Array(2).fill(['https://minion.toss.im/TKZvRw4k', '토스에서 내 벽에 액자 걸어보기']));
  assert.ok(html.indexOf(buttons[0][0]) < html.indexOf('<table'));
  assert.ok(html.lastIndexOf(buttons[1][0]) > html.indexOf('</table>'));
  for (const text of ['토스 미니앱 ‘내 벽에 액자 걸어보기’', '액자 겉 크기와 안에 들어가는 그림 크기는 달라요.', '네 모서리에 점 네 개', '실제 크기에 가깝게', '구멍을 뚫기 전에는 줄자로', '테두리는 3색', '액자는 3개까지', '내 사진을 액자에', '1안과 2안', '사진으로 저장', '휴대폰 밖으로 보내지 않아요.', '소수 셋째 자리에서 반올림']) assert.ok(html.includes(text), text);
  assert.equal((html.match(/<li>/g) ?? []).length, 5);
  assert.ok(html.includes('<a href="index.html">첫 페이지</a>'));
  assert.ok(!/공식|제휴|파트너|<img|<iframe|<script>/.test(html));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'ItemList');
  assert.equal(ld.numberOfItems, 5);
  assert.deepEqual(ld.itemListElement, expected.map(([name, width, height, area, ratio], i) => ({
    '@type': 'ListItem', position: i + 1, item: { '@type': 'Thing', name,
      description: `가로 ${width}cm, 세로 ${height}cm, 넓이 ${area}cm², A4 대비 ${i >= 2 ? '약 ' : ''}${ratio}배` },
  })));
}

test('액자 크기 계산·표·앱 설명·버튼·구조화 데이터와 하위 경로', () => {
  const html = renderFrame(siteConfig('https://town.example/guide/'));
  verifyFrame(html);
  assert.ok(html.includes('href="https://town.example/guide/frame.html"'));
  assert.ok(html.includes('property="og:url" content="https://town.example/guide/frame.html"'));
  assert.ok(/\.frame\{--accent:#[a-f0-9]{6}\}/.test(STYLE));
  assert.ok(STYLE.includes('.frame-sizes{width:100%;'));
});

test('기존 joy HTML과 지역 페이지 생성 함수는 변경 없음', () => {
  const hash = value => createHash('sha256').update(value).digest('hex');
  assert.equal(hash(renderJoy(siteConfig())), '6e0185ed6e4b8fbc11870bfc24e428aa7130240747716023ac4180537503e0d0');
  assert.equal(hash(renderRegion.toString()), '52560db0252bcf2d38cf5e35bcefa08dc4a0d465e839972894bce3e0bb0ef205');
});

function verifyJoy(html) {
  const title = '오늘 뭐 하지? 집에서 바로 할 수 있는 작은 일 10가지';
  const summary = '집에 있는 것만으로 할 수 있는 일을 골랐어요. 마음에 드는 것 하나만 해 보세요.';
  assert.ok(html.includes(`<title>${title}</title>`));
  assert.ok(html.includes(`<h1>${title}</h1>`));
  assert.ok(html.includes(`<p class="summary">${summary}</p>`));
  assert.ok(html.includes(`name="description" content="${summary}"`));
  assert.ok(html.includes('<body class="joy">'));
  const list = html.match(/<ol class="shops">([\s\S]*?)<\/ol>/)[1];
  const cards = [...list.matchAll(/<li><p class="eyebrow">([^<]*)<\/p><h2>([^<]*)<\/h2><p>([^<]*)<\/p><\/li>/g)];
  assert.equal((list.match(/<li>/g) ?? []).length, 10);
  assert.deepEqual(cards.map(m => m.slice(1)), joyCards.map(card => card.map(escapeHtml)));
  const buttons = [...html.matchAll(/<a class="toss" href="([^"]*)">([^<]*)<\/a>/g)];
  assert.deepEqual(buttons.map(m => m.slice(1)), [
    ['https://minion.toss.im/XOGzYDbm', '토스에서 오늘의 카드 뽑기'],
    ['https://minion.toss.im/XOGzYDbm', '나머지 카드는 토스에서 뽑아 보기'],
  ]);
  assert.ok(html.indexOf(buttons[0][0]) < html.indexOf('<ol'));
  assert.ok(html.indexOf(buttons[1][0]) > html.indexOf('</ol>'));
  assert.ok(html.includes('<p class="list-note">앱에 있는 카드 80장 중 10장만 먼저 보여드려요.</p>\n<ol'));
  const explanation = '토스 미니앱 ‘즐거운 하루 일과’에서는 아침, 낮, 저녁, 밤에 카드를 한 장씩 뽑을 수 있어요.';
  assert.ok(html.indexOf(explanation) > html.indexOf('</ol>'));
  assert.ok(html.includes('<a href="index.html">첫 페이지</a>'));
  assert.equal(html.match(/<footer>[\s\S]*?<\/footer>/)[0], '<footer><p>토스가 아니라 개인이 만든 서비스예요.</p></footer>');
  assert.ok(!/자료 기준일|가격|공식|제휴|파트너|운영하는|제공하는/.test(html));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'ItemList');
  assert.equal(ld.numberOfItems, 10);
  assert.deepEqual(ld.itemListElement, joyCards.map(([, name, description], i) => ({
    '@type': 'ListItem', position: i + 1, item: { '@type': 'Thing', name, description },
  })));
}

test('고정 자료 전체 제작: 0·1·10·12곳, 맛보기·총수·버튼·확인 태그·lastmod', async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'town-fixture-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const f = fixture();
  const verification = '\"><script>확인</script>&';
  const data = await build({ ...f.options, outDir: temp, siteUrl: 'https://town.example/', naverVerify: verification, googleVerify: verification });
  assert.equal(new Set(f.calls).size, 21);
  assert.equal(f.calls.length, 21);
  assert.ok(!f.calls.includes('unused.json'));
  const htmlFiles = (await readdir(temp, { recursive: true })).filter(file => file.endsWith('.html'));
  assert.equal(htmlFiles.length, 70);

  const titles = new Set(), descriptions = new Set();
  for (const file of htmlFiles) {
    const html = await readFile(path.join(temp, file), 'utf8');
    const title = html.match(/<title>(.*?)<\/title>/)[1];
    const description = html.match(/name="description" content="([^"]*)"/)[1];
    assert.ok(!titles.has(title), `중복 title: ${file}`);
    assert.ok(!descriptions.has(description), `중복 description: ${file}`);
    titles.add(title); descriptions.add(description);
    const canonical = new URL(file.split(path.sep).join('/'), 'https://town.example/').href;
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`));
    assert.ok(html.includes(`property="og:url" content="${canonical}"`));
    assert.ok(html.includes(`property="og:title" content="${title}"`));
    assert.ok(html.includes(`property="og:description" content="${description}"`));
    assert.ok(!html.includes('noindex'));
    for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^https?:/.test(link)) continue;
      const [target, hash] = link.split('#');
      const targetFile = target ? path.resolve(temp, path.dirname(file), target) : path.join(temp, file);
      const contents = await readFile(targetFile, 'utf8');
      if (hash) assert.ok(contents.includes(`id="${hash}"`), `${file} -> ${link}`);
    }
  }
  verifyJoy(await readFile(path.join(temp, 'joy.html'), 'utf8'));
  verifyFrame(await readFile(path.join(temp, 'frame.html'), 'utf8'));
  const home = await readFile(path.join(temp, 'index.html'), 'utf8');
  assert.ok(home.includes('<h2 id="joy-heading">집에서 할 일이 필요할 때</h2><a href="joy.html">오늘 뭐 하지? 집에서 바로 할 수 있는 작은 일 10가지</a>'));
  assert.ok(home.includes('<h2 id="frame-heading">우리 집 벽에 맞는 액자 크기를 고를 때</h2><a href="frame.html">액자 크기 고르는 법: A4·A3·50×70, 우리 집 벽에 맞춰 보기</a>'));
  assert.ok(home.indexOf('id="frame-heading"') < home.indexOf('<footer>'));
  assert.ok(home.indexOf('id="joy-heading"') > home.indexOf('</ul>'));
  assert.ok(home.indexOf('id="joy-heading"') < home.indexOf('<footer>'));
  for (const name of ['naver-site-verification', 'google-site-verification']) {
    assert.ok(home.includes(`<meta name="${name}" content="${escapeHtml(verification)}">`));
  }
  for (const r of data.regions) for (const kind of ['bap', 'new']) {
    const all = kind === 'bap' ? r.food : r.recent;
    const html = await readFile(path.join(temp, kind, `${r.slug}.html`), 'utf8');
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal((html.match(/<li id="shop-/g) ?? []).length, Math.min(10, all.length));
    assert.equal(ld.numberOfItems, Math.min(10, all.length));
    assert.deepEqual(ld.itemListElement.map(item => item.item.name), all.slice(0, 10).map(s => s.name));
    assert.ok(!/filter-status|data-price|data-group|data-filter|<button|<script>|noindex|example.invalid|site-verification/.test(html));
    const oldLabel = kind === 'bap' ? '토스에서 전국 밥집 보기' : '토스에서 우리 동네 보기';
    const moreLabel = kind === 'bap' ? '나머지 밥집은 토스에서 보기' : '우리 동네 새 가게 더 보기';
    const buttons = [...html.matchAll(/<a class="toss" href="([^"]*)">([^<]*)<\/a>/g)];
    assert.equal(buttons.length, 2);
    assert.equal(buttons[0][2], oldLabel);
    assert.equal(buttons[1][2], all.length > 10 ? moreLabel : oldLabel);
    assert.equal(buttons[0][1], buttons[1][1]);
    assert.ok(html.includes(all.length > 10 ? (kind === 'bap' ? '싼 순으로 10곳만 먼저 보여드려요.' : '최신순으로 10곳만 먼저 보여드려요.') : `${all.length}곳을 모두 보여드려요.`));
    assert.ok(html.includes(kind === 'bap' ? `밥집은 ${all.length}곳` : `가게는 ${all.length}곳`));
    if (kind === 'bap') assert.ok(home.includes(`싼 밥집 ${all.length}곳</a>`));
  }
  const sitemap = await readFile(path.join(temp, 'sitemap.xml'), 'utf8');
  const entries = [...sitemap.matchAll(/<url><loc>(.*?)<\/loc><lastmod>(.*?)<\/lastmod><\/url>/g)];
  assert.equal(entries.length, 70);
  for (const file of htmlFiles) assert.ok(entries.some(([, url]) => url === new URL(file.split(path.sep).join('/'), 'https://town.example/').href));
  for (const [, url, date] of entries) assert.equal(date, (url.endsWith('/joy.html') || url.endsWith('/frame.html')) ? '2026-12-23' : url.includes('/bap/') ? data.bapDate : data.newDate);
  assert.ok(!/filters|filter-status|data-filter|button|\[hidden\]/.test(STYLE));
  await build({ ...f.options, outDir: temp, siteUrl: '', naverVerify: '', googleVerify: '' });
  const unconfigured = await readFile(path.join(temp, 'index.html'), 'utf8');
  assert.ok(unconfigured.includes('noindex'));
  assert.ok(!unconfigured.includes('site-verification'));
  for (const file of htmlFiles) assert.ok((await readFile(path.join(temp, file), 'utf8')).includes('name="robots" content="noindex, follow"'));
  const preview = renderJoy(siteConfig('https://town.example/guide/'));
  verifyJoy(preview);
  assert.ok(preview.includes('href="https://town.example/guide/joy.html"'));
});

test('원격 실패·지역 누락·오래된 기준일이면 기존 결과 보존', async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'town-failure-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await writeFile(path.join(temp, 'index.html'), '이전 게시본');
  for (const problem of ['missing-region', 'missing-file', 'stale', 'invalid-date', 'invalid-shops']) {
    const f = fixture();
    if (problem === 'missing-region') f.index.areas = f.index.areas.filter(a => a.file !== REGIONS[0].slug);
    if (problem === 'missing-file') f.files.delete(`${REGIONS[0].slug}.json`);
    if (problem === 'stale') f.index.updated = '2026-12-12';
    if (problem === 'invalid-date') f.index.updated = '2026-02-30';
    if (problem === 'invalid-shops') f.files.set(`${REGIONS[0].slug}.json`, {});
    await assert.rejects(build({ ...f.options, outDir: temp }));
    assert.equal(await readFile(path.join(temp, 'index.html'), 'utf8'), '이전 게시본');
    assert.deepEqual(await readdir(temp), ['index.html']);
  }
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url))], {
    cwd: temp, env: { ...process.env, NEW_DATA_URL: 'invalid-url' }, encoding: 'utf8',
  });
  assert.notEqual(child.status, 0);
});

test('한국시간 날짜 경계와 10일 허용·11일 거부', () => {
  assert.equal(koreaToday(new Date('2026-12-22T15:00:00Z')), '2026-12-23');
  assert.equal(koreaToday(new Date('2026-12-22T14:59:59Z')), '2026-12-22');
  checkNewDate('2026-12-13', new Date('2026-12-22T15:00:00Z'));
  assert.throws(() => checkNewDate('2026-12-12', new Date('2026-12-22T15:00:00Z')));
});

test('고정 원본에서 bap.json 재생성 및 로컬 새 가게 읽기', async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'town-refresh-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bapFile = path.join(temp, 'bap.json');
  const index = { date: '2026-09-30', areas: [...REGIONS, ...BAP_REGIONS.flatMap(r => (r.districts ?? ['전체']).map(district => ({ ...r, district })))].map(r => ({ ...r, file: `${r.slug}.json` })) };
  const source = [
    { category: 'food', name: '식당', dong: '동', address: '주소', menus: [{ name: '국밥', price: 6000, unused: '제외' }], unused: '제외' },
    { category: 'cafe', name: '카페', menus: [{ name: '커피', price: 1000 }] },
  ];
  const before = structuredClone(source);
  await refreshBap({ bapDir: temp, bapFile, readJson: async file => file.endsWith('index.json') ? index : source });
  const saved = JSON.parse(await readFile(bapFile, 'utf8'));
  assert.equal(saved.date, index.date);
  assert.equal(saved.regions.length, 47);
  assert.ok(saved.regions.every(r => r.shops.length >= 1 && r.shops.every(s => s.category === 'food')));
  assert.ok(!JSON.stringify(saved).includes('unused'));
  assert.deepEqual(source, before);
  const f = fixture();
  const data = await loadData({ newDataUrl: '', newDir: temp, bapFile, now: f.options.now,
    download: async () => { assert.fail('로컬 모드에서 원격 요청'); }, readJson: async file => {
      if (file === bapFile) return saved;
      const name = path.basename(file);
      return name === 'index.json' ? f.index : f.files.get(name);
    } });
  assert.equal(data.regions.length, 20);
  assert.ok(data.regions.every(r => r.food.length === 1 && r.cheap === 1));
});

test('동시 다운로드 상한 8개, HTTP·통신·JSON 실패에 최대 3회 재시도', async () => {
  let active = 0, peak = 0;
  const values = await mapLimit(Array.from({ length: 25 }, (_, i) => i), 8, async i => {
    active++; peak = Math.max(active, peak);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--; return i;
  });
  assert.equal(peak, 8);
  assert.equal(values.length, 25);
  let attempts = 0;
  const result = await remoteJson('https://data.example/index.json', { pause: async () => {}, fetchImpl: async () => {
    attempts++;
    if (attempts === 1) throw new Error('접속 실패');
    if (attempts === 2) return { ok: false, status: 503 };
    if (attempts === 3) return { ok: true, json: async () => { throw new Error('JSON 오류'); } };
    return { ok: true, json: async () => ({ updated: '2026-12-23' }) };
  } });
  assert.equal(attempts, 4);
  assert.equal(result.updated, '2026-12-23');
  attempts = 0;
  await assert.rejects(remoteJson('https://data.example/missing.json', { pause: async () => {}, fetchImpl: async () => {
    attempts++; return { ok: false, status: 404 };
  } }));
  assert.equal(attempts, 4);
});

test('밥집: 싼 순 정렬, food만, 500원 미만과 메뉴 없는 가게 제외', () => {
  const shops = [
    { name: '비싼 집', category: 'food', menus: [{ name: '밥', price: 8000 }] },
    { name: '싼 집', category: 'food', menus: [{ name: '오류', price: 499 }, { name: '국', price: 6000 }, { name: '밥', price: 500 }] },
    { name: '오류 집', category: 'food', menus: [{ name: '오류', price: 0 }] },
    { name: '빈 집', category: 'food', menus: [] },
    { name: '카페', category: 'cafe', menus: [{ name: '커피', price: 1000 }] },
    { name: '숫자 아님', category: 'food', menus: [{ price: '1000' }, { price: NaN }, { price: Infinity }] },
  ];
  const before = structuredClone(shops);
  const rows = selectFood(shops);
  assert.deepEqual(rows.map(s => s.name), ['싼 집', '비싼 집']);
  assert.deepEqual(rows[0].menus.map(m => m.price), [500, 6000]);
  assert.equal(rows[0].representative.name, '밥');
  assert.deepEqual(shops, before, '원본은 바꾸지 않음');
});

test('한 끼 판별: 무게·곁들임·음료·디저트·낱개·어린이·여럿 주문 제외', () => {
  const excluded = [
    '생삼겹(100g)', '닭갈비100g', '삼겹살(국내산140g)', '순두부(600g)', '마라탕(100g)',
    '돼지목살(150 g)', '한우알아서(200G)', '큰소한마리(1kg)', '닭볶음탕(1.2kg)', '흑돼지 한 근',
    '공기밥', '공깃밥', '고기 추가', '우동세트로 변경', '라면사리', '후식 된장찌개', '토핑',
    '반찬(1팩)', '계란찜', '계란말이', '콘샐러드', '도토리묵', '떡꼬치', '고구마튀김 8개',
    '튀김(5개)', '메밀부침', '메밀전병', '빈대떡', '파전', '김치전', '해물부추전', '육전', '새우전',
    '아메리카노', '커피', '녹차', '홍차(아이스)', '음료', '오렌지주스', '식혜', '수정과', '주류', '소주', '생맥주',
    '빵', '꽈배기', '휘낭시에', '마들렌', '모시송편 1팩', '인절미한팩', '시루떡 1팩', '쿠키', '케이크',
    '초밥(1개)', '왕만두(3알)', '낱개 초밥', '만두 1개',
    '어린이국수', '식사(초등학생)', '키즈 우동', '꼬마돈까스', '꼬마돈가스', '피카츄돈까스',
    '대패삼겹살(1인분_기본5인)', '한식뷔페(~초등학생)', '고딧국(2~3인용)', '곰탕(2-3인분)',
    '제육볶음(2인이상)', '김치찌개2인(포장)', '정식(최소 2인)', '샌드위치도시락(단체)',
    '', '  \t ', undefined, null, 123,
  ];
  for (const name of excluded) assert.equal(isMeal(name), false, String(name));
});

test('한 끼 판별: 식사와 낱말 일부가 겹치는 메뉴 보존', () => {
  const included = [
    '김밥', '꼬마김밥', '야채꼬마김밥', '꼬마김밥 5줄', '애기김밥', '주먹밥', '떡볶이', '라면',
    '만두', '만두국', '만둣국', '찐만두', '국수', '떡만두국', '떡만둣국', '떡갈비', '수제 떡갈비', '떡국',
    '전골', '만두전골', '김치전골', '국밥', '찌개', '덮밥', '짜장면', '백반', '뷔페', '도시락',
    '샌드위치', '햄버거', '타코', '점심특선', '고기만두(10개)', '고기만두 10개', '만두(11개)',
    '전주비빔밥', '전주식백반', '차돌된장찌개', '차돌박이 순두부찌개', '차슈동', '전복죽',
    '새우튀김우동', '튀김우동', '꼬치우동', '육전물밀면', '육전잔치국수', '계란말이김밥',
    '닭가슴살샐러드덮밥', '도토리묵밥', '1인보쌈정식', '김치찌개(1인)', '뷔페 1인', '모듬초밥(10P)',
    '소룡포(4개)', '고사리육개장', '고사리 오일 파스타', '오후식사', '토마토스파게티', '새우스파게티',
    '정식(반찬 평균 13개 이상)', '능이오리백숙(도토리묵+영양죽)', '  고기만두\t (10개)  ',
  ];
  for (const name of included) assert.equal(isMeal(name), true, name);
});

test('메뉴 필터 결과로 대표·다른 메뉴·가게 수·싼 가게 수 계산, 공백 정리와 원본 보존', () => {
  const shops = [
    { name: '식당', category: 'food', menus: [
      { name: '우동세트로 변경', price: 1000 }, { name: '반찬(1팩)', price: 2000 },
      { name: '  차돌된장찌개\t  정식  ', price: 7000 }, { name: '  전주비빔밥  ', price: 8000 },
    ] },
    { name: '한 끼 없음', category: 'food', menus: [{ name: '아메리카노', price: 1000 }] },
    { name: '싼 식당', category: 'food', menus: [{ name: '  고기만두\t (10개) ', price: 5500 }] },
  ];
  const before = structuredClone(shops);
  const food = selectFood(shops);
  assert.equal(food.length, 2);
  assert.equal(food.filter(s => s.representative.price <= 6000).length, 1);
  assert.equal(food[0].representative.name, '고기만두 (10개)');
  assert.deepEqual(food[1].menus.map(m => m.name), ['차돌된장찌개 정식', '전주비빔밥']);
  assert.equal(food[1].representative.price, 7000);
  assert.deepEqual(shops, before);
  const region = { ...REGIONS[0], food, recent: [], cheap: 1 };
  const html = renderRegion(region, 'bap', { regions: REGIONS, bapDate: '2026-09-30' }, siteConfig());
  assert.ok(html.includes('밥집은 2곳'));
  assert.ok(html.includes('6천 원 이하 1곳'));
  assert.ok(html.includes('다른 메뉴 · 전주비빔밥 8,000원'));
  assert.ok(!/우동세트로 변경|반찬\(1팩\)|아메리카노|한 끼 없음/.test(html));
});

test('새 가게: 폐업 제외, 0일·29일 포함, 30일·미래·잘못된 날짜 제외, 최신순', () => {
  const shops = [
    { name: '29일', licensed: '2026-11-23' },
    { name: '30일', licensed: '2026-11-22' },
    { name: '오늘', licensed: '2026-12-22', closed: '' },
    { name: '어제', licensed: '2026-12-21' },
    { name: '미래', licensed: '2026-12-23' },
    { name: '폐업', licensed: '2026-12-22', closed: '2026-12-22' },
    { name: '폐업 기록', licensed: '2026-12-22', closed: '알 수 없음' },
    { name: '결측' }, { name: '잘못된 날짜', licensed: '2026-11-31' },
  ];
  assert.deepEqual(selectNew(shops, '2026-12-22').map(s => s.name), ['오늘', '어제', '29일']);
  assert.throws(() => selectNew([], '잘못된 기준일'));
  assert.deepEqual(selectNew([{ name: '윤일 오류', licensed: '2025-02-29' }], '2025-03-01'), []);
});

test('구 합치기: 시도 일치, 지역 정확히 일치 또는 공백 뒤 구만 포함', () => {
  const region = { sido: '경기도', district: '수원시' };
  const cases = [
    ['경기도', '수원시', true], ['경기도', '수원시 장안구', true],
    ['경기도', '수원시 권선구', true], ['경기도', '수원시 영통구', true],
    ['경기도', '수원시 팔달구', true], ['다른도', '수원시 장안구', false],
    ['경기도', '수원시장안구', false], ['경기도', '용인시 수지구', false],
  ];
  for (const [sido, sigungu, expected] of cases) assert.equal(matchesRegion({ sido, sigungu }, region), expected);
  assert.equal(REGIONS.find(r => r.slug === 'gangnam').label, '서울 강남구');
  assert.equal(REGIONS.find(r => r.slug === 'daegu-dong').label, '대구 동구');
});

test('같은 file은 중복 읽지 않음: 동시에 요청하고 경로가 달라도 한 번', async () => {
  let calls = 0;
  const readJson = cachedJsonReader(async () => { calls++; return '{"shops":[]}'; });
  const results = await Promise.all([readJson('./fixture.json'), readJson('fixture.json'), readJson('./x/../fixture.json')]);
  assert.equal(calls, 1);
  assert.equal(results[0], results[1]);
});

test('HTML·속성·JSON-LD 이스케이프와 0곳 제목', () => {
  const bad = '<script>alert("x")</script>&\' 끝';
  assert.equal(escapeHtml('<>&"\''), '&lt;&gt;&amp;&quot;&#39;');
  assert.ok(!jsonLd({ name: bad }).includes('<'));
  assert.equal(JSON.parse(jsonLd({ name: bad })).name, bad);
  const region = { ...REGIONS[2], food: selectFood([{ name: bad, dong: bad, address: bad, category: 'food', menus: [{ name: bad, price: 500 }] }]), recent: [], cheap: 1 };
  const data = { bapDate: '2026-09-30', newDate: '2026-12-22', regions: REGIONS };
  const html = renderRegion(region, 'bap', data, siteConfig());
  assert.ok(!html.includes(bad));
  assert.ok(html.includes(escapeHtml(bad)));
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.ok(!ld.includes('<'));
  assert.equal(JSON.parse(ld).itemListElement[0].item.name, bad);
  const empty = renderRegion({ ...region, food: [], cheap: 0 }, 'bap', data, siteConfig());
  assert.ok(empty.includes('등록된 정보를 기다려요'));
  assert.ok(!empty.includes('6천 원 이하 0곳</h1>'));
  const above = renderRegion({ ...region, food: selectFood([{ category: 'food', name: bad, menus: [{ name: bad, price: 7000 }] }]), cheap: 0 }, 'bap', data, siteConfig());
  assert.ok(above.includes('가격을 확인할 수 있는 1곳'));
  const newHtml = renderRegion({ ...region, recent: [{ name: bad, type: bad, detail: bad, address: bad, licensed: '2026-12-22' }] }, 'new', data, siteConfig());
  assert.ok(!newHtml.includes(bad));
  assert.ok(newHtml.includes(escapeHtml(bad)));
});

test('SITE_URL 검증과 하위 경로', () => {
  assert.equal(siteConfig().noindex, true);
  assert.equal(siteConfig('  ').base, 'https://example.invalid/');
  assert.deepEqual(siteConfig('https://local.example/guide'), { base: 'https://local.example/guide/', noindex: false });
  for (const url of ['file:///tmp/site', 'javascript:alert(1)', 'https://user:pass@localhost', 'https://example.com/?q=x', 'https://example.com/#x']) assert.throws(() => siteConfig(url));
});

// Recount price/order/region aggregation independently; isMeal has separate rule fixtures above.
async function recount() {
  const read = async filename => JSON.parse(await readFile(filename, 'utf8'));
  const bapIndex = await read(path.join(BAP_DIR, 'index.json'));
  const newIndex = await read(path.join(NEW_DIR, 'index.json'));
  const results = [];
  for (const r of [...REGIONS, ...BAP_REGIONS]) {
    const bapFiles = new Set(bapIndex.areas.filter(a => a.sido === r.sido && (r.bapOnly ? !r.districts || r.districts.includes(a.district) : a.district === r.district || a.district.startsWith(r.district + ' '))).map(a => a.file));
    const food = [];
    for (const file of bapFiles) {
      for (const shop of await read(path.join(BAP_DIR, file))) {
        const prices = (shop.menus ?? []).filter(m => typeof m.price === 'number' && Number.isFinite(m.price) && m.price >= 500 && isMeal(m.name)).map(m => m.price);
        if (shop.category === 'food' && prices.length) food.push({ name: shop.name, min: Math.min(...prices) });
      }
    }
    const newFiles = new Set(newIndex.areas.filter(a => a.sido === r.sido && (a.sigungu === r.district || a.sigungu.startsWith(r.district + ' '))).map(a => a.file));
    const recent = [];
    for (const file of newFiles) {
      for (const shop of (await read(path.join(NEW_DIR, file + '.json'))).shops) {
        const date = new Date(shop.licensed + 'T00:00:00Z');
        if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== shop.licensed) continue;
        const age = (+new Date(newIndex.updated + 'T00:00:00Z') - +date) / 86400000;
        if (!shop.closed && age >= 0 && age < 30) recent.push(shop);
      }
    }
    food.sort((a, b) => a.min - b.min || a.name.localeCompare(b.name, 'ko'));
    recent.sort((a, b) => b.licensed.localeCompare(a.licensed) || a.name.localeCompare(b.name, 'ko'));
    results.push({ ...r, food, recent, cheap: food.filter(s => s.min <= 6000).length });
  }
  return results;
}

test('PC 원본 대조: HTML·링크·메타·JSON-LD·집계', { skip: !existsSync(path.join(BAP_DIR, 'index.json')) || !existsSync(path.join(NEW_DIR, 'index.json')) }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'town-site-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const readCounts = new Map();
  const readJson = cachedJsonReader(async filename => {
    readCounts.set(filename, (readCounts.get(filename) ?? 0) + 1);
    return readFile(filename, 'utf8');
  });
  const start = performance.now();
  const generated = await build({ outDir: temp, siteUrl: '', newDataUrl: '', readJson });
  assert.ok(performance.now() - start < 60000, '1분 안에 생성');
  assert.ok([...readCounts.values()].every(n => n === 1));
  const expected = await recount();
  const files = await readdir(temp, { recursive: true });
  const htmlFiles = files.filter(f => f.endsWith('.html'));
  assert.equal(htmlFiles.length, 70);
  assert.equal(files.filter(f => !['bap', 'new'].includes(f)).length, 73);
  const titles = new Set();
  const descriptions = new Set();
  for (const file of htmlFiles) {
    const html = await readFile(path.join(temp, file), 'utf8');
    assert.ok(html.includes('<html lang="ko">'));
    assert.ok(html.includes('name="viewport"'));
    assert.ok(html.includes('name="robots" content="noindex, follow"'));
    const title = html.match(/<title>(.*?)<\/title>/)[1];
    const description = html.match(/name="description" content="([^"]*)"/)[1];
    assert.ok(!titles.has(title), `중복 title: ${file}`);
    assert.ok(!descriptions.has(description), `중복 description: ${file}`);
    titles.add(title); descriptions.add(description);
    const relative = file.split(path.sep).join('/');
    const canonical = `https://example.invalid/${relative}`;
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`));
    assert.ok(html.includes(`property="og:title" content="${title}"`));
    assert.ok(html.includes(`property="og:description" content="${description}"`));
    assert.ok(html.includes(`property="og:url" content="${canonical}"`));
    assert.ok(html.includes('property="og:type" content="website"'));
    for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^https?:/.test(link)) continue;
      const [target, hash] = link.split('#');
      const targetFile = target ? path.resolve(temp, path.dirname(file), target) : path.join(temp, file);
      const contents = await readFile(targetFile, 'utf8');
      if (hash) assert.ok(contents.includes(`id="${hash}"`), `${file} -> ${link}`);
    }
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(ld['@type'], 'ItemList');
    if (file === 'index.html') { assert.equal(ld.numberOfItems, 67); continue; }
    if (file === 'joy.html') { verifyJoy(html); continue; }
    if (file === 'frame.html') { verifyFrame(html); continue; }
    assert.equal((html.match(/class="toss"/g) ?? []).length, 2);
    const slug = path.basename(file, '.html');
    const r = expected.find(r => r.slug === slug);
    const actual = [...generated.regions, ...generated.bapRegions].find(r => r.slug === slug);
    const food = relative.startsWith('bap/');
    const total = food ? r.food.length : r.recent.length;
    assert.equal(food ? actual.food.length : actual.recent.length, total);
    assert.equal(actual.cheap, r.cheap);
    assert.ok(description.includes(food ? `밥집은 ${total}곳` : `가게는 ${total}곳`));
    assert.ok(html.includes(`<h1>${title}</h1>`));
    if (food && r.cheap) assert.equal(title, `${r.label} 착한가격업소 밥집, 6천 원 이하 ${r.cheap}곳`);
    if (!food) assert.equal(title, `${r.label} 새로 생긴 가게, 최근 30일 ${total}곳`);
    if (food && total) assert.ok(description.includes(r.food[0].min.toLocaleString('ko-KR') + '원'));
    assert.equal(ld.numberOfItems, Math.min(10, total));
    assert.equal((html.match(/<li id="shop-/g) ?? []).length, Math.min(10, total));
    assert.deepEqual(ld.itemListElement.map(entry => entry.item.name), (food ? r.food : r.recent).slice(0, 10).map(s => s.name));
    for (const [i, entry] of ld.itemListElement.entries()) {
      assert.equal(entry.position, i + 1);
      assert.equal(entry.item.url, `${canonical}#shop-${i + 1}`);
      assert.equal(entry.item.address, (food ? actual.food : r.recent)[i].address);
      assert.ok(!('aggregateRating' in entry.item));
    }
    if (food) {
      assert.ok(html.includes('한 끼로 먹을 수 있는 메뉴만 골라 가장 싼 메뉴를 보여드려요. 고기 100g 값, 음료, 반찬은 뺐어요. 행정안전부 공개 자료로 만든 페이지이고 공식 사이트가 아니에요.'));
      for (const shop of actual.food) for (const menu of shop.menus) {
        assert.equal(isMeal(menu.name), true);
        assert.equal(menu.name, menu.name.replace(/\s+/g, ' ').trim());
      }
      assert.ok(!html.includes('data-price'));
      assert.ok(description.includes(generated.bapDate));
    } else {
      assert.deepEqual([...html.matchAll(/datetime="([^"]+)"/g)].map(m => m[1]), r.recent.slice(0, 10).map(s => s.licensed));
      assert.ok(description.includes(generated.newDate));
    }
    assert.ok(!/filter-status|data-group|data-filter|<button|<script>/.test(html));
  }
  let sitemap = await readFile(path.join(temp, 'sitemap.xml'), 'utf8');
  assert.equal((sitemap.match(/<loc>/g) ?? []).length, 70);
  for (const file of htmlFiles) assert.ok(sitemap.includes(new URL(file.split(path.sep).join('/'), 'https://example.invalid/').href));
  assert.ok((await readFile(path.join(temp, 'robots.txt'), 'utf8')).includes('Sitemap: https://example.invalid/sitemap.xml'));
  await build({ outDir: temp, siteUrl: 'https://town.example/guide/', newDataUrl: '' });
  for (const file of htmlFiles) {
    const html = await readFile(path.join(temp, file), 'utf8');
    assert.ok(!html.includes('noindex'), file);
    assert.ok(html.includes(`href="https://town.example/guide/${file.split(path.sep).join('/')}"`));
  }
  sitemap = await readFile(path.join(temp, 'sitemap.xml'), 'utf8');
  assert.ok(!sitemap.includes('example.invalid'));
  assert.ok(sitemap.includes('https://town.example/guide/bap/suwon.html'));
  assert.ok((await readFile(path.join(temp, 'robots.txt'), 'utf8')).includes('https://town.example/guide/sitemap.xml'));
});

test('포인트 색과 흰 글자의 명암비 4.5:1 이상', () => {
  function luminance(hex) {
    const rgb = hex.match(/../g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  }
  assert.ok(/\.joy\{--accent:#[a-f0-9]{6}\}/.test(STYLE));
  assert.equal(new Set([...STYLE.matchAll(/--accent:#([a-f0-9]{6})/g)].map(m => m[1])).size, 4);
  for (const [, color] of STYLE.matchAll(/--accent:#([a-f0-9]{6})/g)) assert.ok(1.05 / (luminance(color) + .05) >= 4.5);
});

test('착한가격업소 전용 지역: 지역 묶음, 없는 새 가게 링크 금지, 주소 중복 없음', () => {
  assert.equal(new Set([...REGIONS, ...BAP_REGIONS].map(r => r.slug)).size, 47);
  assert.equal(new Set([...REGIONS, ...BAP_REGIONS].map(r => r.label)).size, 47);
  const region = { ...BAP_REGIONS[0], food: [], recent: [], cheap: 0 };
  const html = renderRegion(region, 'bap', { regions: REGIONS, bapRegions: BAP_REGIONS, bapDate: '2026-09-30' }, siteConfig());
  assert.ok(html.includes('대전 착한가격업소 밥집'));
  assert.ok(!html.includes('../new/'));
  assert.ok(html.includes('공식 사이트가 아니에요'));
});

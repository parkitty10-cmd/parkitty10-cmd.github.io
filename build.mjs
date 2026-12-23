import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const BAP_DIR = path.resolve(ROOT, '../../싼밥집_토스/public/data');
export const NEW_DIR = path.resolve(ROOT, '../../동네새가게_토스/public/data');
export const REGIONS = [
  ['충청북도', '청주시', 'cheongju'], ['충청남도', '천안시', 'cheonan'],
  ['경기도', '수원시', 'suwon'], ['경상남도', '창원시', 'changwon'],
  ['서울특별시', '강남구', 'gangnam'], ['경기도', '용인시', 'yongin'],
  ['제주특별자치도', '제주시', 'jeju'], ['서울특별시', '영등포구', 'yeongdeungpo'],
  ['강원특별자치도', '원주시', 'wonju'], ['경기도', '고양시', 'goyang'],
  ['서울특별시', '강서구', 'seoul-gangseo'], ['경기도', '평택시', 'pyeongtaek'],
  ['대구광역시', '동구', 'daegu-dong'], ['서울특별시', '관악구', 'gwanak'],
  ['서울특별시', '송파구', 'songpa'], ['울산광역시', '남구', 'ulsan-nam'],
  ['서울특별시', '은평구', 'eunpyeong'], ['경기도', '부천시', 'bucheon'],
  ['부산광역시', '부산진구', 'busanjin'], ['경기도', '남양주시', 'namyangju'],
].map(([sido, district, slug]) => ({ sido, district, slug,
  label: /특별시|광역시/.test(sido) && district.endsWith('구')
    ? `${sido.replace(/특별시|광역시/g, '')} ${district}` : district }));
// 착한가격업소 밥집 페이지만 있는 지역. districts가 null이면 시·도 전체, 배열이면 그 구만 묶는다.
export const BAP_REGIONS = [
  ['대전', '대전광역시', null, 'daejeon'], ['부산', '부산광역시', null, 'busan'], ['대구', '대구광역시', null, 'daegu'],
  ['인천', '인천광역시', null, 'incheon'], ['서울', '서울특별시', null, 'seoul'], ['울산', '울산광역시', null, 'ulsan'],
  ['광주', '전남광주통합특별시', ['광산구', '남구', '동구', '북구', '서구'], 'gwangju'], ['세종시', '세종특별자치시', null, 'sejong'],
  ['춘천시', '강원특별자치도', ['춘천시'], 'chuncheon'], ['강릉시', '강원특별자치도', ['강릉시'], 'gangneung'],
  ['속초시', '강원특별자치도', ['속초시'], 'sokcho'], ['안산시', '경기도', ['안산시'], 'ansan'],
  ['성남시', '경기도', ['성남시'], 'seongnam'], ['의정부시', '경기도', ['의정부시'], 'uijeongbu'],
  ['파주시', '경기도', ['파주시'], 'paju'], ['김해시', '경상남도', ['김해시'], 'gimhae'],
  ['진주시', '경상남도', ['진주시'], 'jinju'], ['포항시', '경상북도', ['포항시'], 'pohang'],
  ['경주시', '경상북도', ['경주시'], 'gyeongju'], ['구미시', '경상북도', ['구미시'], 'gumi'],
  ['전주시', '전북특별자치도', ['전주시'], 'jeonju'], ['군산시', '전북특별자치도', ['군산시'], 'gunsan'],
  ['익산시', '전북특별자치도', ['익산시'], 'iksan'], ['여수시', '전남광주통합특별시', ['여수시'], 'yeosu'],
  ['순천시', '전남광주통합특별시', ['순천시'], 'suncheon'], ['아산시', '충청남도', ['아산시'], 'asan'],
  ['충주시', '충청북도', ['충주시'], 'chungju'],
].map(([label, sido, districts, slug]) => ({ label, sido, districts, slug, bapOnly: true }));
const matchesBap = (area, region) => region.bapOnly
  ? area.sido === region.sido && (!region.districts || region.districts.includes(area.district))
  : matchesRegion(area, region, 'district');

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const jsonLd = value => JSON.stringify(value).replace(/</g, '\\u003c');
const money = value => `${value.toLocaleString('ko-KR')}원`;
const compareName = (a, b) => String(a.name).localeCompare(String(b.name), 'ko');

const normalizeMenuName = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

export function isMeal(menuName) {
  const name = normalizeMenuName(menuName);
  const compact = name.replace(/\s/g, '');
  if (!compact) return false;
  // Quantity, age and order conditions take precedence over dish names.
  if (/\d+(?:\.\d+)?(?:k?g|그램|킬로그램)|한근/i.test(compact)) return false;
  if (/공[깃기]밥|추가|변경|(?<!고)사리|(?<!오)후식|토핑/.test(compact)) return false;
  if (/어린이|초등|키즈|꼬마돈[까가]스|꼬마돈카츠|피카츄돈[까가]스/.test(compact)) return false;
  if (/(?:[2-9]|\d{2,})(?:[~～–−-]\d+)?인|1인(?:분)?(?:부터|이상)|최소\d*인|기본\d+인|단체/.test(compact)) return false;
  if (/(?:^|[^\d])1(?:개|알|p)(?![a-z])|\d+알|낱개/i.test(compact)) return false;

  // Recognize complete dishes before checking side/dessert words within them.
  // This preserves e.g. 전주비빔밥, 차돌찌개, 튀김우동 and 계란말이김밥.
  if (/김밥|주먹밥|떡볶이|라면|라멘|만[두둣]|국수|떡갈비|떡국|전골|국밥|찌개|덮밥|비빔밥|볶음밥|짜장면|자장면|백반|뷔페|도시락|샌드위치|햄버거|타코|점심특선|정식|묵밥|우동|쌈밥|스파게티|식사|백숙/.test(compact)) return true;

  if (/반찬|계란찜|달걀찜|계란말이|달걀말이|샐러드|도토리묵|꼬치|튀김|부침|전병|빈대떡|두부김치|콩국물/.test(compact)) return false;
  if (/전(?:$|[(/+소중대小中大])/.test(compact)) return false;
  if (/^(?:전|두부|촌두부)(?:$|\()/.test(compact)) return false;
  if (/커피|아메리카노|라[떼테]|에스프레소|카푸치노|콜드브루|음료|에이드|주스|쥬스|스무디|콜라|사이다|식혜|수정과|맥주|소주|막걸리|와인|하이볼|칵테일|주류/.test(compact)) return false;
  if (/(?:차|티)(?:$|\()/.test(compact)) return false;
  if (/빵|떡|과자|디저트|꽈배기|휘낭시에|피낭시에|마들렌|송편|인절미|케이크|케익|쿠키|도넛|도너츠|와플|마카롱|빙수|아이스크림|스콘|크루아상|크로와상|크로플|푸딩/.test(compact)) return false;
  return true;
}

export function selectFood(shops) {
  return shops.filter(s => s.category === 'food').map(s => {
    const menus = (s.menus ?? []).filter(m => typeof m.price === 'number' && Number.isFinite(m.price) && m.price >= 500 && isMeal(m.name))
      .map(m => ({ ...m, name: normalizeMenuName(m.name) })).sort((a, b) => a.price - b.price || compareName(a, b));
    return { ...s, menus, representative: menus[0] };
  }).filter(s => s.representative).sort((a, b) => a.representative.price - b.representative.price || compareName(a, b));
}

export function dateNumber(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const n = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === value ? n : NaN;
}
export function selectNew(shops, updated) {
  const reference = dateNumber(updated);
  if (!Number.isFinite(reference)) throw new Error('새 가게 기준일을 확인해 주세요.');
  return shops.filter(s => {
    const age = (reference - dateNumber(s.licensed)) / 86400000;
    return !s.closed && age >= 0 && age < 30;
  }).slice().sort((a, b) => b.licensed.localeCompare(a.licensed) || compareName(a, b));
}
export const matchesRegion = (area, region, field = 'sigungu') => area.sido === region.sido &&
  (area[field] === region.district || area[field]?.startsWith(`${region.district} `));

// The cache is shared across both indexes and all regions for this build.
export function cachedJsonReader(read = filename => readFile(filename, 'utf8')) {
  const cache = new Map();
  return filename => {
    const key = path.resolve(filename);
    if (!cache.has(key)) cache.set(key, Promise.resolve(read(key)).then(JSON.parse));
    return cache.get(key);
  };
}
export const koreaToday = (now = new Date()) => new Date(+now + 9 * 3600000).toISOString().slice(0, 10);
export function checkNewDate(updated, now = new Date()) {
  const age = (dateNumber(koreaToday(now)) - dateNumber(updated)) / 86400000;
  if (!Number.isFinite(age) || age > 10) throw new Error('새 가게 기준일이 잘못되었거나 10일 넘게 오래됐어요.');
}
function safeFile(file, extension = '') {
  if (typeof file !== 'string' || !/^[a-zA-Z0-9_-]+(?:\.json)?$/.test(file)) throw new Error('잘못된 지역 파일 이름');
  return file + extension;
}
export async function remoteJson(url, { fetchImpl = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  // 최초 요청 실패 뒤 최대 3회 재시도. 응답 파싱 실패도 재시도한다.
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === 3) throw new Error(`새 가게 자료 다운로드 실패: ${url}`, { cause: error });
      await pause(500 * 2 ** attempt);
    }
  }
}
export async function mapLimit(values, limit, fn) {
  const results = new Array(values.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= values.length) return;
      results[i] = await fn(values[i]);
    }
  }));
  return results;
}
export async function refreshBap({ bapDir = BAP_DIR, bapFile = path.join(ROOT, 'bap.json'), readJson = cachedJsonReader() } = {}) {
  const index = await readJson(path.join(bapDir, 'index.json'));
  if (!Number.isFinite(dateNumber(index.date))) throw new Error('밥집 기준일 오류');
  const regions = await Promise.all([...REGIONS, ...BAP_REGIONS].map(async region => {
    const files = [...new Set(index.areas.filter(a => matchesBap(a, region)).map(a => a.file))];
    if (!files.length) throw new Error(`밥집 지역 누락: ${region.slug}`);
    const shops = (await Promise.all(files.map(file => readJson(path.join(bapDir, safeFile(file)))))).flat()
      .filter(s => s.category === 'food').map(s => ({ name: s.name, category: s.category, dong: s.dong, address: s.address,
        menus: (s.menus ?? []).map(m => ({ name: m.name, price: m.price })) }));
    return { slug: region.slug, shops };
  }));
  const result = { date: index.date, regions };
  await writeFile(bapFile, JSON.stringify(result) + '\n', 'utf8');
  return result;
}
export async function loadData({ bapFile = path.join(ROOT, 'bap.json'), newDir = NEW_DIR,
  newDataUrl = process.env.NEW_DATA_URL, readJson = cachedJsonReader(), download = remoteJson, now = new Date() } = {}) {
  const base = newDataUrl ? new URL(newDataUrl.replace(/\/?$/, '/')) : null;
  if (base && !['http:', 'https:'].includes(base.protocol)) throw new Error('NEW_DATA_URL은 http(s) 주소여야 해요.');
  const readNew = file => base ? download(new URL(file, base).href) : readJson(path.join(newDir, file));
  const [bap, newIndex] = await Promise.all([readJson(bapFile), readNew('index.json')]);
  if (!Number.isFinite(dateNumber(bap.date))) throw new Error('밥집 기준일 오류');
  checkNewDate(newIndex.updated, now);
  const regionFiles = REGIONS.map(region => {
    const files = [...new Set(newIndex.areas.filter(a => matchesRegion(a, region)).map(a => safeFile(a.file, '.json')))];
    if (!files.length) throw new Error(`새 가게 지역 파일 누락: ${region.slug}`);
    return files;
  });
  const files = [...new Set(regionFiles.flat())];
  const contents = await mapLimit(files, 8, async file => {
    const value = await readNew(file);
    if (!Array.isArray(value.shops)) throw new Error(`새 가게 목록 오류: ${file}`);
    return value.shops;
  });
  const byFile = new Map(files.map((file, i) => [file, contents[i]]));
  const readFood = region => {
    const entry = bap.regions.find(r => r.slug === region.slug);
    if (!entry || !Array.isArray(entry.shops)) throw new Error(`밥집 지역 누락: ${region.slug}`);
    const food = selectFood(entry.shops);
    return { food, cheap: food.filter(s => s.representative.price <= 6000).length };
  };
  const regions = REGIONS.map((region, i) => {
    const recent = selectNew(regionFiles[i].flatMap(file => byFile.get(file)), newIndex.updated);
    return { ...region, ...readFood(region), recent };
  });
  const bapRegions = BAP_REGIONS.map(region => ({ ...region, ...readFood(region), recent: [] }));
  return { regions, bapRegions, bapDate: bap.date, newDate: newIndex.updated };
}

export function siteConfig(siteUrl) {
  const supplied = typeof siteUrl === 'string' && siteUrl.trim() !== '';
  const url = new URL(supplied ? siteUrl.trim() : 'https://example.invalid/');
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error('SITE_URL에는 쿼리·해시·인증 정보 없는 http(s) 주소를 써 주세요.');
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`;
  return { base: url.href, noindex: !supplied };
}

function shell({ title, description, relative, config, body, kind = '', items = [] }) {
  const e = escapeHtml;
  const url = new URL(relative, config.base).href;
  const prefix = relative.includes('/') ? '../' : '';
  const structured = { '@context': 'https://schema.org', '@type': 'ItemList', name: title,
    numberOfItems: items.length, itemListElement: items.map((item, i) => ({
      '@type': 'ListItem', position: i + 1, item,
    })) };
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)}</title><meta name="description" content="${e(description)}">
${relative === 'index.html' ? [['naver-site-verification', config.naverVerify], ['google-site-verification', config.googleVerify]].filter(([, value]) => value).map(([name, value]) => `<meta name="${name}" content="${e(value)}">`).join('\n') : ''}
${config.noindex ? '<meta name="robots" content="noindex, follow">' : ''}
<link rel="canonical" href="${e(url)}"><meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(description)}"><meta property="og:type" content="website"><meta property="og:url" content="${e(url)}">
<link rel="stylesheet" href="${prefix}style.css"><script type="application/ld+json">${jsonLd(structured)}</script>
</head><body class="${kind}"><a class="skip" href="#main">본문으로 가기</a><header><a href="${prefix}index.html">우리 동네 밥집과 새 가게</a><span>개인이 만든 동네 정보</span></header>
<main id="main">${body}</main></body></html>\n`;
}
const footer = (source, date) => `<footer><p>${escapeHtml(source)} · 자료 기준일 <time>${escapeHtml(date)}</time></p><p>실제 가격·영업 여부는 다를 수 있어요.</p><p>토스가 아니라 개인이 만든 서비스예요.</p></footer>`;
const toss = (kind, label) => `<a class="toss" href="${kind === 'bap' ? 'https://minion.toss.im/X9nnl4v' : 'https://minion.toss.im/Xi0SjIp'}">${label ?? (kind === 'bap' ? '토스에서 전국 밥집 보기' : '토스에서 우리 동네 보기')}</a>`;
export function renderRegion(region, kind, data, config) {
  const e = escapeHtml;
  const isFood = kind === 'bap';
  const all = isFood ? region.food : region.recent;
  const visible = all.slice(0, 10);
  const title = isFood ? (region.cheap ? `${region.label} 착한가격업소 밥집, 6천 원 이하 ${region.cheap}곳`
    : `${region.label} 착한가격업소 밥집${all.length ? `, 가격을 확인할 수 있는 ${all.length}곳` : ', 등록된 정보를 기다려요'}`)
    : `${region.label} 새로 생긴 가게, 최근 30일 ${all.length}곳`;
  const summary = isFood ? `자료 기준일 ${data.bapDate}, ${region.label} 착한가격업소 가운데 한 끼 메뉴가 있는 밥집은 ${all.length}곳이에요. ${all.length
    ? `가장 싼 메뉴는 ${all[0].name}의 ${all[0].representative.name}, ${money(all[0].representative.price)}이에요.`
    : '조건에 맞는 밥집 정보가 아직 없어요.'}`
    : `자료 기준일 ${data.newDate}, ${region.label}에서 최근 30일 동안 허가받고 폐업 기록이 없는 가게는 ${all.length}곳이에요.`;
  const list = visible.map((s, i) => isFood
    ? `<li id="shop-${i + 1}"><p class="eyebrow">${e(s.dong || '동 정보 없음')}</p><h2>${e(s.name)}</h2><p class="price">${money(s.representative.price)}</p><p class="primary-menu">${e(s.representative.name)}</p>${s.menus.length > 1 ? `<p class="secondary">다른 메뉴 · ${s.menus.slice(1, 3).map(m => `${e(m.name)} ${money(m.price)}`).join(' · ')}</p>` : ''}<p class="address">${e(s.address)}</p></li>`
    : `<li id="shop-${i + 1}"><p class="eyebrow">${e(s.type)}${s.detail ? ` · ${e(s.detail)}` : ''}</p><h2>${e(s.name)}</h2><p class="licensed">허가일 <time datetime="${e(s.licensed)}">${e(s.licensed)}</time></p><p class="address">${e(s.address)}</p></li>`).join('\n');
  const otherKind = isFood ? 'new' : 'bap';
  const pool = isFood ? [...data.regions, ...(data.bapRegions ?? [])] : data.regions;
  const offset = pool.findIndex(r => r.slug === region.slug);
  const neighbors = Array.from({ length: 5 }, (_, i) => pool[(offset + i + 1) % pool.length]);
  const relative = `${kind}/${region.slug}.html`;
  const pageUrl = new URL(relative, config.base).href;
  const body = `<p class="eyebrow">${e(region.label)} · ${isFood ? '메뉴 가격으로 찾아요' : '허가일로 살펴봐요'}</p><h1>${e(title)}</h1><p class="summary">${e(summary)}</p>
${toss(kind)}
${!isFood ? '<p class="notice">영업 허가일 기준이라 아직 문을 열지 않은 가게도 있을 수 있어요.</p>' : '<p class="notice">한 끼로 먹을 수 있는 메뉴만 골라 가장 싼 메뉴를 보여드려요. 고기 100g 값, 음료, 반찬은 뺐어요. 행정안전부 공개 자료로 만든 페이지이고 공식 사이트가 아니에요.</p>'}
<section aria-label="가게 목록"><p class="list-note">${all.length > 10 ? (isFood ? '싼 순으로 10곳만 먼저 보여드려요.' : '최신순으로 10곳만 먼저 보여드려요.') : `${all.length}곳을 모두 보여드려요.`}</p>
<ol class="shops">${list}</ol>${visible.length ? '' : '<p class="empty">조건에 맞는 가게가 없어요. 다른 지역도 살펴보세요.</p>'}</section>
${toss(kind, all.length > 10 ? (isFood ? '나머지 밥집은 토스에서 보기' : '우리 동네 새 가게 더 보기') : undefined)}
<nav class="related" aria-label="다른 동네 정보">${region.bapOnly ? '' : `<h2>같은 동네 더 보기</h2><a href="../${otherKind}/${region.slug}.html">${e(region.label)} ${isFood ? '새로 생긴 가게' : '착한가격업소 밥집'}</a>`}<h2>다른 지역도 살펴봐요</h2><ul>${neighbors.map(r => `<li><a href="${r.slug}.html">${e(r.label)} ${isFood ? '착한가격업소 밥집' : '새로 생긴 가게'}</a></li>`).join('')}</ul><a href="../index.html">지역 전체 보기</a></nav>
${footer(isFood ? '행정안전부 착한가격업소' : '지방행정 인허가 자료', isFood ? data.bapDate : data.newDate)}`;
  return shell({ title, description: summary, relative, config, body, kind,
    items: visible.map((s, i) => ({ '@type': 'LocalBusiness', name: s.name, address: s.address, url: `${pageUrl}#shop-${i + 1}` })) });
}

const JOY_LASTMOD = '2026-12-23';
const JOY_TITLE = '오늘 뭐 하지? 집에서 바로 할 수 있는 작은 일 10가지';
const JOY_SUMMARY = '집에 있는 것만으로 할 수 있는 일을 골랐어요. 마음에 드는 것 하나만 해 보세요.';
const JOY_CARDS = [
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
export function renderJoy(config) {
  const e = escapeHtml;
  const button = label => `<a class="toss" href="https://minion.toss.im/XOGzYDbm">${e(label)}</a>`;
  const body = `<h1>${e(JOY_TITLE)}</h1><p class="summary">${e(JOY_SUMMARY)}</p>
${button('토스에서 오늘의 카드 뽑기')}
<section aria-label="작은 일 목록"><p class="list-note">앱에 있는 카드 80장 중 10장만 먼저 보여드려요.</p>
<ol class="shops">${JOY_CARDS.map(([time, name, description]) => `<li><p class="eyebrow">${e(time)}</p><h2>${e(name)}</h2><p>${e(description)}</p></li>`).join('')}</ol></section>
${button('나머지 카드는 토스에서 뽑아 보기')}
<p>토스 미니앱 ‘즐거운 하루 일과’에서는 아침, 낮, 저녁, 밤에 카드를 한 장씩 뽑을 수 있어요.</p>
<nav class="related" aria-label="관련 링크"><a href="index.html">첫 페이지</a></nav>
<footer><p>토스가 아니라 개인이 만든 서비스예요.</p></footer>`;
  return shell({ title: JOY_TITLE, description: JOY_SUMMARY, relative: 'joy.html', config, body, kind: 'joy',
    items: JOY_CARDS.map(([, name, description]) => ({ '@type': 'Thing', name, description })) });
}

export const STYLE = `:root{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#252522;background:#fff;font-size:18px;line-height:1.65;--accent:#843b12}*{box-sizing:border-box}body{margin:0}.new{--accent:#185c38}.joy{--accent:#403078}.frame{--accent:#654321}header,main{max-width:680px;margin:auto;padding:24px}header{border-bottom:1px solid #d8d8d2;display:flex;flex-wrap:wrap;gap:6px 20px;justify-content:space-between}header span{font-size:17px;color:#55554e}a{color:var(--accent);text-underline-offset:4px;overflow-wrap:anywhere}a:hover{text-decoration-thickness:2px}h1{font-size:clamp(29px,7vw,40px);line-height:1.35;letter-spacing:-.04em;margin:16px 0 22px;word-break:keep-all}h2{font-size:23px;line-height:1.4;margin:6px 0 12px;word-break:keep-all}p{margin:10px 0}.summary{font-size:19px}.eyebrow{font-size:17px;color:#59594f;margin-bottom:4px}.toss{display:flex;min-height:56px;padding:12px 16px;align-items:center;justify-content:center;background:var(--accent);color:white;font-weight:700;text-decoration:none;margin:26px 0}.notice,.list-note,.secondary,.address{color:#55554e;font-size:17px}.notice{border-left:3px solid var(--accent);padding-left:14px;margin:24px 0}a:focus-visible{outline:3px solid #252522;outline-offset:4px}.shops,.regions,.related ul{list-style:none;padding:0;margin:0}.shops>li{border-top:1px solid #d8d8d2;padding:24px 0}.shops>li:last-child{border-bottom:1px solid #d8d8d2}.price{font-size:40px;line-height:1.3;letter-spacing:-.04em;font-weight:800;color:var(--accent);margin:12px 0 2px}.primary-menu{font-size:19px;margin-top:4px}.licensed{color:var(--accent);font-size:22px;font-weight:700}.licensed time{white-space:nowrap}.address{overflow-wrap:anywhere}.related{margin-top:36px;border-top:1px solid #d8d8d2;padding-top:24px}.related h2{margin-top:24px}.related a,.regions a{display:inline-flex;align-items:center;min-height:48px;padding:8px 0}.related li{border-bottom:1px solid #eee}.regions>li{padding:20px 0;border-top:1px solid #d8d8d2}.regions h2{margin:0}.region-links{display:flex;flex-wrap:wrap;gap:4px 24px}footer{border-top:1px solid #d8d8d2;margin-top:40px;padding-top:20px;color:#55554e;font-size:17px}.skip{position:absolute;left:16px;top:-100px;background:white;padding:12px;z-index:2}.skip:focus{top:12px}.empty{padding:24px 0}.frame-sizes{width:100%;border-collapse:collapse;font-size:clamp(14px,3.8vw,17px);font-variant-numeric:tabular-nums;text-align:right;margin:20px 0}.frame-sizes caption{text-align:left;font-weight:700;margin-bottom:8px}.frame-sizes th,.frame-sizes td{padding:12px 4px;border-bottom:1px solid #d8d8d2}.frame-sizes th:first-child{text-align:left;white-space:nowrap}.frame-sizes td span{font-size:.9em;color:#55554e}@media(max-width:360px){header,main{padding:20px 16px}.licensed{font-size:20px}}\n`;

const FRAME_LASTMOD = '2026-12-23';
const FRAME_TITLE = '액자 크기 고르는 법: A4·A3·50×70, 우리 집 벽에 맞춰 보기';
const FRAME_SUMMARY = '다섯 가지 액자 크기를 가로·세로·넓이로 비교하고, A4 종이를 벽에 붙여 우리 집에 맞는 크기를 가늠해 보세요.';
const FRAME_SIZES = [['A4', 21, 29.7], ['A3', 29.7, 42], ['40×50', 40, 50], ['50×70', 50, 70], ['60×90', 60, 90]];
const frameArea = (width, height) => Math.round(width * height * 10) / 10;
const frameRatio = (width, height) => Number((frameArea(width, height) / frameArea(21, 29.7)).toFixed(2));
export function renderFrame(config) {
  const button = label => `<a class="toss" href="https://minion.toss.im/TKZvRw4k">${escapeHtml(label)}</a>`;
  const descriptions = FRAME_SIZES.map(([name, width, height]) => ({ '@type': 'Thing', name,
    description: `가로 ${width}cm, 세로 ${height}cm, 넓이 ${frameArea(width, height)}cm², A4 대비 ${frameRatio(width, height) === 1 || frameRatio(width, height) === 2 ? '' : '약 '}${frameRatio(width, height)}배` }));
  const body = `<h1>${escapeHtml(FRAME_TITLE)}</h1><p class="summary">${escapeHtml(FRAME_SUMMARY)}</p>
${button('토스에서 내 벽에 액자 걸어보기')}
<section aria-labelledby="sizes-heading"><h2 id="sizes-heading">액자 다섯 크기를 비교해 보세요</h2>
<p>토스 미니앱 ‘내 벽에 액자 걸어보기’에서 고를 수 있는 크기예요. 아래 표는 세로로 놓았을 때의 가로와 세로예요. 가로로 놓으면 두 길이가 서로 바뀌고 넓이는 같아요.</p>
<table class="frame-sizes"><caption>크기별 가로·세로와 넓이</caption><thead><tr><th scope="col">크기</th><th scope="col">가로<br>(cm)</th><th scope="col">세로<br>(cm)</th><th scope="col">넓이(cm²)<br>A4 대비</th></tr></thead><tbody>${FRAME_SIZES.map(([name, width, height], i) => `<tr><th scope="row">${name}</th><td>${width}</td><td>${height}</td><td>${frameArea(width, height)}<br><span>${i < 2 ? '' : '약 '}${frameRatio(width, height)}배</span></td></tr>`).join('')}</tbody></table>
<p class="list-note">넓이는 가로×세로로 계산했어요. A4 넓이 623.7cm²로 나눈 배수는 소수 셋째 자리에서 반올림했어요. 넓이가 2배여도 가로와 세로가 각각 2배라는 뜻은 아니에요.</p>
<p class="notice">액자 겉 크기와 안에 들어가는 그림 크기는 달라요. 표의 크기만 보고 고르지 말고, 구매할 제품의 겉 크기와 그림이 들어가는 크기를 각각 확인해 주세요.</p></section>
<section class="related" aria-labelledby="steps-heading"><h2 id="steps-heading">A4 종이를 벽에 붙여 가늠하는 순서</h2><ol>
<li>A4 종이 한 장(21×29.7cm)을 준비해 액자를 걸고 싶은 벽에 평평하게 붙여 주세요.</li>
<li>종이와 주변 벽이 함께 보이도록 사진을 찍어 주세요.</li>
<li>앱에서 사진 속 A4 종이의 네 모서리에 점 네 개를 맞춰 주세요. 종이 크기를 기준으로 액자를 실제 크기에 가깝게 보여 줘요.</li>
<li>다섯 크기를 바꿔 보며 벽과 주변 물건 사이에 어떻게 들어가는지 살펴보세요.</li>
<li>사진으로 어림한 크기라 실제와 다를 수 있어요. 구멍을 뚫기 전에는 줄자로 액자 크기와 걸 위치를 확인해 주세요.</li></ol></section>
<section class="related" aria-labelledby="features-heading"><h2 id="features-heading">내 벽에서 비교하고 저장해 보세요</h2><p>테두리는 3색 중에서 고를 수 있고, 액자는 3개까지 놓을 수 있어요. 내 사진을 액자에 넣어 볼 수도 있어요.</p><p>1안과 2안을 번갈아 비교하고, 마음에 드는 모습은 사진으로 저장할 수 있어요.</p><p>사진은 휴대폰 안에서만 쓰며 휴대폰 밖으로 보내지 않아요.</p></section>
${button('토스에서 내 벽에 액자 걸어보기')}
<nav class="related" aria-label="관련 링크"><a href="index.html">첫 페이지</a></nav>
<footer><p>토스가 아니라 개인이 만든 서비스예요.</p></footer>`;
  return shell({ title: FRAME_TITLE, description: FRAME_SUMMARY, relative: 'frame.html', config, body, kind: 'frame', items: descriptions });
}

export async function build({ outDir = path.join(ROOT, 'site'), siteUrl = process.env.SITE_URL, naverVerify = process.env.NAVER_VERIFY, googleVerify = process.env.GOOGLE_VERIFY, ...dataOptions } = {}) {
  const config = { ...siteConfig(siteUrl), naverVerify, googleVerify };
  const data = await loadData(dataOptions);
  await Promise.all(['bap', 'new'].map(dir => mkdir(path.join(outDir, dir), { recursive: true })));
  const total = data.regions.length + data.bapRegions.length;
  const title = `우리 동네 착한가격업소 밥집과 새로 생긴 가게, ${total}개 지역 안내`;
  const description = '전국 여러 지역의 착한가격업소 밥집 메뉴 가격과 최근 허가받은 새 가게를 살펴봐요. 지역을 고르면 주소와 자료 기준일도 확인할 수 있어요.';
  const links = [...data.regions.flatMap(r => ['bap', 'new'].map(kind => `${kind}/${r.slug}.html`)), ...data.bapRegions.map(r => `bap/${r.slug}.html`)];
  const allRegions = [...data.regions, ...data.bapRegions];
  const body = `<p class="eyebrow">동네에서 쓸모 있는 정보</p><h1>우리 동네 밥집과<br>새 가게를 찾아봐요</h1><p class="summary">밥집 메뉴 가격과 최근 30일 동안 허가받은 가게를 모았어요. 지역을 고르면 주소까지 바로 볼 수 있어요.</p><p>더 많은 정보는 각 페이지의 토스 링크에서 볼 수 있어요.</p><ul class="regions">${data.regions.map(r => `<li><h2>${escapeHtml(r.label)}</h2><div class="region-links"><a href="bap/${r.slug}.html">싼 밥집 ${r.food.length}곳</a><a href="new/${r.slug}.html">새 가게 ${r.recent.length}곳</a></div></li>`).join('')}</ul><section class="related" aria-labelledby="bap-heading"><h2 id="bap-heading">착한가격업소 밥집, 다른 지역도 있어요</h2><ul>${data.bapRegions.map(r => `<li><a href="bap/${r.slug}.html">${escapeHtml(r.label)} 착한가격업소 밥집 ${r.food.length}곳</a></li>`).join('')}</ul></section><section class="related" aria-labelledby="joy-heading"><h2 id="joy-heading">집에서 할 일이 필요할 때</h2><a href="joy.html">오늘 뭐 하지? 집에서 바로 할 수 있는 작은 일 10가지</a></section><section class="related" aria-labelledby="frame-heading"><h2 id="frame-heading">우리 집 벽에 맞는 액자 크기를 고를 때</h2><a href="frame.html">${escapeHtml(FRAME_TITLE)}</a></section><footer><p>밥집: 행정안전부 착한가격업소 · 자료 기준일 ${escapeHtml(data.bapDate)}</p><p>새 가게: 지방행정 인허가 자료 · 자료 기준일 ${escapeHtml(data.newDate)}</p><p>실제 가격·영업 여부는 다를 수 있어요.</p><p>토스가 아니라 개인이 만든 서비스예요.</p></footer>`;
  const outputs = [['index.html', shell({ title, description, relative: 'index.html', config, body,
    items: links.map(link => ({ '@type': 'WebPage', url: new URL(link, config.base).href,
      name: `${allRegions.find(r => link.endsWith(`/${r.slug}.html`)).label} ${link.startsWith('bap/') ? '착한가격업소 밥집' : '새로 생긴 가게'}` })) })],
  ['style.css', STYLE], ['joy.html', renderJoy(config)], ['frame.html', renderFrame(config)],
  ...data.regions.flatMap(r => ['bap', 'new'].map(kind => [`${kind}/${r.slug}.html`, renderRegion(r, kind, data, config)])),
  ...data.bapRegions.map(r => [`bap/${r.slug}.html`, renderRegion(r, 'bap', data, config)])];
  const urls = ['index.html', ...links, 'joy.html', 'frame.html'].map(link => ({ url: new URL(link, config.base).href, date: link === 'frame.html' ? FRAME_LASTMOD : link === 'joy.html' ? JOY_LASTMOD : link.startsWith('bap/') ? data.bapDate : link.startsWith('new/') ? data.newDate : [data.bapDate, data.newDate].sort().at(-1) }));
  outputs.push(['sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(({ url, date }) => `<url><loc>${escapeHtml(url)}</loc><lastmod>${date}</lastmod></url>`).join('')}</urlset>\n`]);
  outputs.push(['robots.txt', `User-agent: *\nAllow: /\nSitemap: ${new URL('sitemap.xml', config.base).href}\n`]);
  await Promise.all(outputs.map(([file, contents]) => writeFile(path.join(outDir, file), contents, 'utf8')));
  return { ...data, config };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const start = performance.now();
  if (process.argv.includes('--refresh-bap')) {
    await refreshBap();
    console.log('bap.json 갱신 완료');
  } else {
    const data = await build();
    console.log(`HTML ${data.regions.length * 2 + data.bapRegions.length + 3}개 생성 완료 (${((performance.now() - start) / 1000).toFixed(2)}초)`);
    console.log(`밥집 기준일 ${data.bapDate} / 새 가게 기준일 ${data.newDate}`);
    console.log('지역 | 밥집 수 | 6천 원 이하 수 | 새 가게 수');
    for (const r of [...data.regions, ...data.bapRegions]) console.log(`${r.label} | ${r.food.length} | ${r.cheap} | ${r.bapOnly ? '-' : r.recent.length}`);
    if (data.config.noindex) console.log('SITE_URL 미설정: 모든 페이지에 noindex를 넣었어요.');
  }
}

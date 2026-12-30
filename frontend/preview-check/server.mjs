// Serves the built pages and answers /api/v1 as the server does. Real requests, no interception.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const here = import.meta.dirname;
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
};
const folder = '/images/breeds/american_saddlebred/redchestnut.webp';
const p = (n) => folder.replace('redchestnut', n);
const as = 'American Saddlebred';
const rows = [
  ['Aurora Belle', 17, 'Mare', 'Palomino', p('classicpalomino'), 'Northwind Farm', 6850],
  [
    'Midnight Sovereign',
    17,
    'Stallion',
    'Black Seal Brown',
    p('blacksealbrown'),
    'Clove Creek',
    4700,
    'private',
    500,
  ],
  ['Elegant Beauty', 7, 'Mare', 'Red Chestnut', p('redchestnut'), 'Alder Hollow', 3250],
  ['Bold Heritage', 13, 'Mare', 'Buckskin', null, 'Wildflower', 6800],
  ['Ivory Lullaby', 10, 'Stallion', 'Dapple Grey', p('dapplegrey'), 'Brackenfield', 5050],
  [
    'Champagne Waltz',
    10,
    'Stallion',
    'Classic Champagne',
    p('classicchampagne'),
    'Havenwood',
    2900,
    'private',
    450,
  ],
  ['Dancing Lantern', 9, 'Stallion', 'Bay', null, 'Brackenfield', 6700, 'public', 600],
  ['Duchess of Dell', 6, 'Mare', 'Blood Bay', p('bloodbay'), 'Willowmere', 4950],
  ['Eclipse Heart', 5, 'Mare', 'Dark Seal Brown', p('darksealbrown'), 'Clove Creek', 2800],
  [
    'Grandmoonlitmeadowsovereignwhisper',
    4,
    'Stallion',
    'Bay',
    null,
    'Northwind Farm',
    null,
    'private',
    300,
  ],
  ['Old Faithful', 12, 'Stallion', 'Copper Bay', p('copperbay'), 'TestUser', null, 'public', 700],
];
const horses = rows.map(([name, age, sex, color, imageUrl, username, price, mode, fee], i) => ({
  id: 100001 + i,
  name,
  // One breed that has no painting: its horse shows "Portrait pending".
  breed: name.startsWith('Grandmoonlit') ? 'Marwari' : as,
  age,
  sex,
  color,
  owner: { username },
  sire: { id: 1, name: 'Mist Flight' },
  dam: { id: 2, name: 'Desert Fire' },
  isOwnHorse: username === 'TestUser',
  isShortlisted: false,
  stats: {},
  revealedTraits: { positive: ['curiousMind'], negative: i === 1 ? ['nervousNature'] : [] },
  traitLabels: { curiousMind: 'Curious', nervousNature: 'Nervous' },
  imageUrl,
  sale: price ? { price } : null,
  stud: mode ? { mode, fee } : null,
}));
const mares = ['Wren', 'Pip', 'Rose of the Long Valley and the Silver River'].map((name, i) => ({
  id: 11 + i,
  name,
  sex: 'Mare',
  ageYears: i === 1 ? 2 : 5,
  breed: { id: 5, name: as },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
}));
const listings = horses.map(({ id, name, breed, age, sex, imageUrl, sale, stud }) => ({
  id,
  name,
  breed,
  age,
  sex,
  imageUrl,
  sale,
  stud,
}));
const names = [
  'Clover Dancer',
  'Copper Lace',
  'Dawn Secret',
  'Desert Dream',
  'Distant Lark',
  'Evening Song',
  'Frosted Duchess',
  'Gilded Lily',
  'Honey Spirit',
  'Grandmoonlitmeadowsovereignwhisper',
  'Lady Melody',
  'Midnight Storm',
];
const sales = names.map((horseName, i) => ({
  id: 50 - i,
  horseId: i === 6 ? null : 100060 + i,
  breedName: i === 6 ? null : as,
  imageUrl: i % 3 === 2 || i === 6 ? null : horses[(i * 2) % 9].imageUrl,
  horseName,
  salePrice: 2450 + i * 310,
  soldAt: new Date(Date.now() - i * 40 * 864e5).toISOString(),
  type: i % 2 ? 'bought' : 'sold',
  counterparty: rows[i % 9][5],
}));
createServer(async (request, response) => {
  const url = new URL(request.url, 'http://x');
  const mode = /mode=([^;]+)/.exec(request.headers.cookie ?? '')?.[1] ?? '';
  const send = (body, status = 200) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  const json = (data, more = {}) => send({ success: true, data, ...more });
  const refuse = (status, code, data) =>
    send({ success: false, message: 'server words', code, data }, status);
  if (url.pathname.startsWith('/api/')) {
    let text = '';
    for await (const chunk of request) text += chunk;
    const body = text ? JSON.parse(text) : {};
    const at = url.pathname.replace('/api/v1', '');
    if (at === '/auth/csrf-token') return send({ csrfToken: 'x' });
    if (request.method !== 'GET')
      await new Promise((r) => setTimeout(r, mode === 'slow' ? 4000 : 120));
    if (at === '/breeds') return json([{ id: 5, name: as, description: null }]);
    if (at === '/marketplace/colors') return json(['Red Chestnut', 'Bay']);
    if (at === '/horses') return json(mares);
    if (at === '/studs/requests' || at.includes('stud-requests')) return json({ requests: [] });
    if (at === '/marketplace/search') {
      const q = url.searchParams;
      const wanted = (q.get('horseId') ?? '').replace('#', '');
      let found = wanted ? horses.filter(({ id }) => id === Number(wanted)) : horses;
      const find = (q.get('find') ?? '').toLowerCase();
      if (find) found = found.filter((h) => h.name.toLowerCase().includes(find));
      // The ring reads the refused horse again: it is somebody else's now, or the player's.
      if (wanted && (mode === 'sold' || mode === 'yours'))
        found = found.map((h) => ({ ...h, sale: null, isOwnHorse: mode === 'yours' }));
      else if (q.get('forSale') === 'false' || q.get('forSale') === '0')
        found = found.filter((h) => h.stud);
      const total = find ? found.length : 185389;
      return json({
        horses: found,
        pagination: { page: 1, limit: 30, total, totalPages: Math.ceil(total / 30) },
      });
    }
    if (at.startsWith('/marketplace/buy/')) {
      if (mode === 'sold') return refuse(400, 'notForSale');
      if (mode === 'yours') return refuse(400, 'alreadyYours');
      if (mode === 'price' && body.price === 3250)
        return refuse(409, 'priceChanged', { currentPrice: 3600 });
      return json({
        horseName: 'Elegant Beauty',
        salePrice: body.price,
        sellerUsername: 'Alder Hollow',
        saleId: 1,
        newBalance: 100,
      });
    }
    if (at.startsWith('/marketplace/shortlist/'))
      return mode === 'star' ? refuse(404) : json({ horseId: 1, isShortlisted: true });
    if (at === '/marketplace/my-listings')
      return json(mode === 'none' ? [] : listings, {
        pagination: { page: 1, limit: 30, total: 11, totalPages: 1 },
      });
    if (at.startsWith('/marketplace/list/')) return json({});
    if (at.endsWith('/stud-listing')) return mode === 'edit' ? refuse(500) : json({});
    if (at === '/marketplace/history') {
      const older = url.searchParams.has('cursor');
      return json(older ? sales.slice(8) : sales.slice(0, 8), {
        pageInfo: { nextCursor: older ? null : 'o', hasMore: !older },
      });
    }
    if (at.startsWith('/studs/') || at === '/horses/foals')
      return mode === 'stud' ? refuse(409) : json({ requestId: 1 });
    return json(null);
  }
  const [, build, ...rest] = url.pathname.split('/');
  const file = rest.join('/');
  // /<build>/ opens a page; everything else it asks for comes from the root, so the page is told by a cookie.
  const from = /build=([^;]+)/.exec(request.headers.cookie ?? '')?.[1] ?? build;
  const name =
    url.pathname === '/' || !path.extname(url.pathname)
      ? '/index.html'
      : decodeURIComponent(url.pathname);
  for (const root of [path.join(here, `dist-${from}`), path.join(here, '../public')]) {
    const found = await readFile(path.join(root, name)).catch(() => null);
    if (found === null) continue;
    response.writeHead(200, {
      'content-type': types[path.extname(name)] ?? 'application/octet-stream',
    });
    return response.end(found);
  }
  return response.writeHead(404).end(file);
}).listen(4790, '127.0.0.1', () => console.log('serving'));

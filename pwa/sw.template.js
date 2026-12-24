/**
 * サービスワーカー（フェーズ5・PWA）。ビルドのときに vite.config.ts が、下の PRECACHE（しまうファイルの一覧）と VERSION（版の印）を埋めて dist/sw.js にする。
 * - 最初に開いたとき、ゲームのファイルをすべて端末にしまう → 次からは電波がなくても遊べる
 * - ページ（index.html）は「まずネット、だめなら しまった分」：新しい版を出したら、次に開いたときに新しくなる
 * - assets/ のファイルは名前に中身の印（ハッシュ）が付いているので、「しまった分を先に」使う
 * - 広告（googlesyndication など）や他のサイトへの通信、オンライン駅伝の API、アクセス解析は、さわらない
 */
const VERSION = '__VERSION__';
const CACHE = 'ekiden-' + VERSION;
const PRECACHE = __PRECACHE__;
/** サーバーが Vary を付けても、同じ URL ならしまった分を使う（モジュールの読み込みは Origin が付くので、無いと外れる） */
const MATCH = { ignoreVary: true };

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE.map((p) => new Request(p, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ekiden-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // オンライン駅伝の API と、アクセス解析（Vercel の /_vercel/insights/）はしまわない（いつもネットから）
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_vercel/')) return;

  // ページを開く：まずネット。つながらなければ、しまっておいたそのページ（ポリシーなど）か、ゲーム本体の index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          const isApp = url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
          if (res.ok && isApp) caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() =>
          caches
            .match(url.pathname, MATCH)
            .then((page) => (url.pathname.endsWith('.html') && !url.pathname.endsWith('/index.html') && page) || caches.match('./index.html', MATCH).then((r) => r || caches.match('./', MATCH))),
        ),
    );
    return;
  }

  // それ以外：しまった分があればそれ、無ければネットから取ってしまう
  event.respondWith(
    caches.match(req, MATCH).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

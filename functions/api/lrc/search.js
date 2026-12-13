const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

function clean(value, max = 100) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

function mapLrclib(item) {
  return {
    source: 'lrclib', id: String(item.id || ''), title: item.trackName || item.name || '',
    artist: item.artistName || '', album: item.albumName || '', duration: Number(item.duration) || 0,
    instrumental: !!item.instrumental, hasSynced: !!item.syncedLyrics, hasPlain: !!item.plainLyrics,
  };
}

async function searchLrclib(title, artist) {
  const url = new URL('https://lrclib.net/api/search');
  if (title && artist) {
    url.searchParams.set('track_name', title);
    url.searchParams.set('artist_name', artist);
  } else url.searchParams.set('q', title || artist);
  const response = await fetch(url, {
    headers: { 'Lrclib-Client': 'JuziLyricsWeb/1.0 (https://juzi-lyrics.pages.dev)', Accept: 'application/json' },
    signal: AbortSignal.timeout(9000),
  });
  if (response.status === 429) {
    const error = new Error('LRCLIB rate limited');
    error.retryAfter = Number(response.headers.get('retry-after')) || 30;
    throw error;
  }
  if (!response.ok) throw new Error('LRCLIB HTTP ' + response.status);
  const rows = await response.json();
  return Array.isArray(rows) ? rows.slice(0, 15).map(mapLrclib) : [];
}

async function searchNetease(query) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    Referer: 'https://music.163.com/', Origin: 'https://music.163.com', Accept: 'application/json, text/plain, */*',
  };
  let cookie = '';
  try {
    const home = await fetch('https://music.163.com/', { headers, signal: AbortSignal.timeout(5000) });
    cookie = home.headers.get('set-cookie') || '';
  } catch (_) {}
  if (cookie) headers.Cookie = cookie.split(/,(?=[^;]+=)/)[0];
  const url = new URL('https://music.163.com/api/cloudsearch/pc');
  url.searchParams.set('s', query);
  url.searchParams.set('type', '1');
  url.searchParams.set('limit', '15');
  url.searchParams.set('offset', '0');
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error('网易云 HTTP ' + response.status);
  const payload = await response.json();
  const songs = payload?.result?.songs;
  if (!Array.isArray(songs)) throw new Error('网易云返回格式异常');
  return songs.slice(0, 15).map(song => ({
    source: 'netease', id: String(song.id || ''), title: song.name || '',
    artist: (song.ar || song.artists || []).map(x => x.name).filter(Boolean).join(' / '),
    cover: song.al?.picUrl || song.album?.picUrl || '',
    album: song.al?.name || song.album?.name || '', duration: (Number(song.dt || song.duration) || 0) / 1000,
    hasSynced: true, hasPlain: false,
  }));
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const title = clean(url.searchParams.get('title'));
  const artist = clean(url.searchParams.get('artist'));
  const query = clean(url.searchParams.get('q') || [title, artist].filter(Boolean).join(' '));
  if (!title && !artist && !query) return json({ error: '请输入歌曲名或歌手。' }, 400);

  const [lrclib, netease] = await Promise.allSettled([
    searchLrclib(title || query, artist),
    searchNetease(query),
  ]);
  const results = [];
  const errors = [];
  if (lrclib.status === 'fulfilled') results.push(...lrclib.value);
  else errors.push({ source: 'lrclib', message: lrclib.reason?.message || '搜索失败', retryAfter: lrclib.reason?.retryAfter || 0 });
  if (netease.status === 'fulfilled') results.push(...netease.value);
  else errors.push({ source: 'netease', message: netease.reason?.message || '搜索失败' });
  return json({ results, errors });
}

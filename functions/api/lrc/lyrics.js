const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const source = url.searchParams.get('source');
  const id = url.searchParams.get('id') || '';
  let upstream;
  let headers = { Accept: 'application/json' };

  if (source === 'lrclib' && /^\d{1,20}$/.test(id)) {
    upstream = 'https://lrclib.net/api/get/' + id;
    headers['Lrclib-Client'] = 'JuziLyricsWeb/1.0 (https://juzi-lyrics.pages.dev)';
  } else if (source === 'netease' && /^\d{1,24}$/.test(id)) {
    upstream = 'https://music.163.com/api/song/lyric?id=' + id + '&lv=-1&tv=-1';
    headers = {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      Referer: 'https://music.163.com/', Origin: 'https://music.163.com',
    };
  } else return json({ error: '歌词来源或歌曲编号无效。' }, 400);

  try {
    const response = await fetch(upstream, { headers, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return json({ error: '歌词源暂不可用。' }, response.status === 429 ? 429 : 502);
    const payload = await response.json();
    const syncedLyrics = source === 'lrclib' ? (payload.syncedLyrics || '') : (payload.lrc?.lyric || '');
    const plainLyrics = source === 'lrclib' ? (payload.plainLyrics || '') : (payload.tlyric?.lyric || '');
    return json({ syncedLyrics, plainLyrics });
  } catch (_) {
    return json({ error: '连接歌词源失败，请稍后再试。' }, 502);
  }
}

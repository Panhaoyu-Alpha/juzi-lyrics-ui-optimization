const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file),'utf8');
const js = read('app.js');
const parse = vm.runInNewContext(js.slice(js.indexOf('function parseLRC'),js.indexOf('function onlineLrcCacheKey'))+';parseLRC');
test('timed lyrics support offsets, repeated timestamps and stable order',()=>{
  assert.deepEqual(Array.from(parse('[offset:+500]\n[00:05][00:01.500]a\n[00:00]b'),l=>l.t),[0,1,4.5]);
  assert.equal(parse('[offset:-600]\n[00:03.2]a')[0].t,3.8);
});
test('every local catalog entry loads through the player and yields an ordered timeline', async()=>{
  const songs=JSON.parse(read('data/songs.json'));
  let inline=0;
  const load=vm.runInNewContext(js.slice(js.indexOf('async function loadLocalLRC'),js.indexOf('async function setLocalTrack'))+';loadLocalLRC',{
    parseLRC:parse,localSongs:songs,
    fetch:async url=>{
      assert(!url.includes('\n'));
      const file=decodeURIComponent(new URL(url,'https://local.test').pathname);
      return {ok:true,text:()=>read(file)};
    },console
  });
  for(const song of songs){
    if(song.lrc?.includes('\n'))inline++;
    const lines=await load(song);
    assert.ok(lines.length&&lines.every((line,i)=>Number.isFinite(line.t)&&line.text.length&&(!i||line.t>=lines[i-1].t)),song.artist+' '+song.title);
  }
  console.log(songs.length+' local songs checked, '+inline+' inline');
});
test('all used stage icons are available on both platforms',()=>{
  const keys=new Set();
  for(const file of fs.readdirSync(root).filter(n=>/\.(html|js)$/.test(n)).concat(['event/host.html','event/audience.html'])){
    for(const m of read(file).matchAll(/(?:data-glyph="|juziIcon\(')([a-z]+)["']/g))keys.add(m[1]);
  }
  for(const style of ['line','material']){
    const sprite=read('assets/icons/'+style+'.svg');
    for(const key of keys)assert.ok(sprite.includes('id="'+key+'"'),style+' icon '+key);
  }
});

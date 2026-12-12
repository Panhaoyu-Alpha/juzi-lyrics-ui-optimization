/* Per-platform local account memory; credentials never enter player broadcast state. */
(function(root){
 'use strict';
 const AGE=30*86400000,allowed=new Set(['kugou','qq','netease']);
 const legacy=p=>'juzi_'+p+'OutputSession_v1',saved=p=>'juzi_musicAccount_v2_'+p,pref=p=>'juzi_musicRemember_v1_'+p;
 const parse=(storage,key)=>{try{return JSON.parse(storage.getItem(key)||'null');}catch{return null;}};
 const complete=c=>!!c&&typeof c.token==='string'&&!!c.token&&typeof c.userid==='string'&&!!c.userid;
 function clean(c){const out={};if(c&&typeof c==='object')for(const [k,v]of Object.entries(c)){if((['token','userid','dfid','mid','guid','__csrf'].includes(k)||k.startsWith('KUGOU_API_'))&&typeof v==='string'&&v.length<16000)out[k]=v;}return out;}
 function create(local,session,now=Date.now){
  const check=p=>{if(!allowed.has(p))throw new Error('Unknown music platform');};
  const remove=(storage,key)=>{try{storage.removeItem(key);}catch{}};
  const write=(storage,key,value)=>{try{storage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
  function remember(p){check(p);return parse(local,pref(p))!==false;}
  function clear(p){check(p);remove(local,saved(p));remove(session,legacy(p));}
  function save(p,c,{newLogin=false}={}){
   check(p);const cookies=clean(c);write(session,legacy(p),cookies);
   if(!remember(p)||!complete(cookies)){remove(local,saved(p));return false;}
   const old=parse(local,saved(p)),valid=old?.version===2&&old.expiresAt>now()&&old.expiresAt<=now()+AGE&&complete(old.cookies);
   const expiresAt=!newLogin&&valid?old.expiresAt:now()+AGE;
   return write(local,saved(p),{version:2,expiresAt,cookies});
  }
  function load(p){
   check(p);const record=parse(local,saved(p));
   if(remember(p)&&record){
    if(record.version!==2||!Number.isFinite(record.expiresAt)||record.expiresAt<=now()||record.expiresAt>now()+AGE||!complete(record.cookies)){clear(p);return {};}
    const cookies=clean(record.cookies);write(session,legacy(p),cookies);return cookies;
   }
   if(!remember(p))remove(local,saved(p));
   const cookies=clean(parse(session,legacy(p)));
   if(complete(cookies)&&remember(p))save(p,cookies);
   return cookies;
  }
  function setRemember(p,value,cookies){check(p);write(local,pref(p),!!value);if(value)return save(p,cookies);remove(local,saved(p));return true;}
  return {load,save,clear,remember,setRemember};
 }
 const api={create,AGE};
 try{api.store=create(root.localStorage,root.sessionStorage);}catch{const memory=new Map(),storage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};api.store=create(storage,storage);}
 root.JuziMusicSessions=api;if(typeof module==='object')module.exports=api;
})(typeof window==='object'?window:globalThis);

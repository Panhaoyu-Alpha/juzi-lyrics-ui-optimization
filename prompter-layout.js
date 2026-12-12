(function(root){
 'use strict';
 const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
 const letters=text=>segmenter?Array.from(segmenter.segment(text),x=>x.segment):Array.from(text);
 function wrap(text,width,measure){
  const chars=letters(String(text||'').replace(/[\r\n\t]+/g,' ')),result=[];let start=0;
  while(start<chars.length){let end=start,lastBreak=-1;while(end<chars.length&&(end===start||measure(chars.slice(start,end+1).join(''))<=width)){if(/[\s，。！？；、,.!?;]/u.test(chars[end]))lastBreak=end+1;end++;}if(end<chars.length&&lastBreak>start+(end-start)*.45)end=lastBreak;const line=chars.slice(start,end).join('').trim();if(line)result.push(line);start=end;}
  return result.length?result:[''];
 }
 function rows(parts,index,time,start,end){
  const current=parts[index]||[''],pages=Math.max(1,Math.ceil(current.length/2)),span=end-start;
  const page=span>0?Math.min(pages-1,Math.max(0,Math.floor((time-start)/span*pages))):0,offset=page*2;
  return [current[offset]||'',current[offset+1]??parts[index+1]?.[0]??''];
 }
 function fontSize(preferred,width,rowHeight){return Math.max(28,Math.min(Number(preferred)||80,Math.max(32,width/12),Math.max(28,rowHeight*.7)));}
 const api={wrap,rows,fontSize};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JuziPrompterLayout=api;
})(typeof window==='undefined'?globalThis:window);

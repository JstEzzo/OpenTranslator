"use strict";
// Google requests use POST bodies: URL escaping is not the payload size.
const SEPARATOR = " [|] ";
function plan(entries, {maxCharacters=4500,maxBytes=18000,maxItems=100}={}) {
  const batches=[],oversized=[];let batch=[],characters=0,bytes=0;
  const flush=()=>{if(batch.length)batches.push(batch);batch=[];characters=0;bytes=0;};
  for(const entry of entries){const source=entry[0],length=[...source].length,size=Buffer.byteLength(source,'utf8');
    if(length>maxCharacters||size>maxBytes){oversized.push(entry);continue;}
    const extra=batch.length?SEPARATOR.length:0;
    if(batch.length && (characters+extra+length>maxCharacters||bytes+extra+size>maxBytes||batch.length>=maxItems))flush();
    const separator=batch.length?SEPARATOR.length:0;batch.push(entry);characters+=separator+length;bytes+=separator+size;
  }flush();return {batches,oversized};
}
// How many entries from the start of the queue fit in one request. Always at
// least one, so a single long text still goes alone when the limit is small.
function take(entries, {maxCharacters=4500,maxBytes=18000,maxItems=100}={}) {
  let count=0,characters=0,bytes=0;
  for(const entry of entries){const length=[...entry[0]].length,size=Buffer.byteLength(entry[0],'utf8');
    const extra=count?SEPARATOR.length:0;
    if(count && (characters+extra+length>maxCharacters||bytes+extra+size>maxBytes||count>=maxItems))break;
    count++;characters+=extra+length;bytes+=extra+size;
  }return count;
}
// Size of the first `count` entries, measured like take().
function measure(entries, count) {
  let characters=0,bytes=0;
  entries.slice(0,count).forEach((entry,i)=>{const extra=i?SEPARATOR.length:0;characters+=extra+[...entry[0]].length;bytes+=extra+Buffer.byteLength(entry[0],'utf8');});
  return {maxCharacters:characters,maxBytes:bytes,maxItems:count};
}
module.exports={plan,take,measure,SEPARATOR};

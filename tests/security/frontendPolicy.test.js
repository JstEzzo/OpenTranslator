'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),http=require('http');
const {server}=require('../../src/services/httpServer');
let pass=0,fail=0;
async function test(name,fn){try{await fn();pass++;console.log('ok '+name);}catch(e){fail++;console.error('FAIL '+name+': '+e.message);}}
function request(url){return new Promise((resolve,reject)=>{const req=http.get({host:'127.0.0.1',port:server.address().port,path:url},res=>{let body='';res.on('data',data=>body+=data);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));});req.setTimeout(3000,()=>req.destroy(new Error('timeout')));req.on('error',reject);});}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 await test('HTML has a script policy without inline or eval exceptions',async()=>{
  const response=await request('/');assert.equal(response.status,200);const csp=response.headers['content-security-policy'];
  assert(csp,'HTML needs an explicit CSP');assert(/(?:^|;)\s*script-src\s+'self'\s*(?:;|$)/.test(csp));assert(!/unsafe-inline|unsafe-eval/.test(csp));
 });
 await test('HTML cannot be framed and cannot change its base URL or embed objects',async()=>{
  const response=await request('/index.html');const csp=response.headers['content-security-policy']||'';
  for(const directive of ["frame-ancestors 'none'","base-uri 'none'","object-src 'none'"])assert(csp.includes(directive),directive);
  assert.equal(response.headers['x-frame-options'],'DENY');
 });
 await test('current HTML entry point needs only same-origin external scripts',()=>{
  const html=fs.readFileSync(path.join(global.WWW_DIR,'index.html'),'utf8');const tags=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];assert(tags.length>=2);
  for(const tag of tags){assert(!tag[2].trim(),'Inline scripts require migration before strict CSP');const src=tag[1].match(/\bsrc="([^"]+)"/);assert(src);assert(!/^(?:[a-z]+:|\/\/)/i.test(src[1]));}
  assert(!/\bon[a-z]+\s*=/i.test(html),'Inline event handlers conflict with strict CSP');
 });
 await test('local health and UI script still respond normally',async()=>{
  const health=await request('/api/health');assert.equal(health.status,200);assert.equal(JSON.parse(health.body).status,'healthy');
  const start=await request('/app.js');assert.equal(start.status,200);
  const script=await request('/app/core.js');assert.equal(script.status,200);assert(script.body.includes('async function rpc'));
 });
})().catch(e=>{fail++;console.error(e.stack);}).finally(()=>{server.close();require('../../src/services/cache').closeDb();const memory=require('../../src/core/quality/translationMemory');if(memory.db?.open)memory.db.close();console.log(`pass=${pass} fail=${fail}`);process.exitCode=fail?1:0;});

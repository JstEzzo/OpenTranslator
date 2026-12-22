"use strict";
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'opent-repetition-'));
global.DATA_DIR=path.join(root,'state');global.ROOT=path.resolve(__dirname, '../../..');global.CFG_PATH=path.join(global.DATA_DIR,'config.json');global.log=()=>{};
const quality=require('../../../src/core/quality/translationQuality'),QA=require('../../../src/core/quality/qaEngine');
const memory=require('../../../src/core/quality/translationMemory'),{TranslationMemory2}=memory;
const detector=require('../../../src/core/detection/engineDetector'),translator=require('../../../src/translation/translator'),http=require('../../../src/core/providers/providerHttp');
const prior={detect:detector.detect,batch:translator.translateBatch,get:http.get,post:http.post};let pass=0;
(async()=>{
 const plan=require('../../../src/translation/papagoBatchPlan');
 assert.notEqual(QA.validate('Traveler: {Wait, what!?','Viajante: {Espere, o quê!?').qaStatus,'fail');pass++;
 assert.equal(QA.validate('Traveler: {Wait, what!?','Viajante: }Espere, o quê!?').qaStatus,'fail');pass++;
 assert.equal(QA.validate('Traveler: Wait, what!?','Viajante: {Espere, o quê!?').qaStatus,'fail');pass++;
 const entry=(text,index)=>[text,[{id:String(index)}]];
 const japanese=Array.from({length:plan.BATCH_TEXTS*2+2},(_,i)=>entry('村へようこそ。'+i,i));
 const jpPlan=plan(japanese,'auto');
 assert.deepStrictEqual(jpPlan.map(batch=>batch.length),[plan.BATCH_TEXTS,plan.BATCH_TEXTS,2]);
 assert(jpPlan.every(batch=>batch.source==='ja'));pass++;
 const ambiguous=plan(['Hello traveler','El viajero espera','旅館','hello こんにちは'].map(entry),'auto');
 assert(ambiguous.every(batch=>batch.length===1&&batch.source==='auto'));pass++;
 const scripts=plan(['안녕하세요','어서오세요','こんにちは'].map(entry),'auto');
 assert.deepStrictEqual(scripts.map(batch=>[batch.source,batch.length]),[['ko',2],['ja',1]]);pass++;
 assert.equal(plan([entry('あ'.repeat(1300),0),entry('い'.repeat(1300),1)],'auto').length,2);pass++;
 assert.equal(plan(['こんにちは','こんばんは'].map(entry),'en')[0].source,'en');pass++;
 for(const [source,target] of [['Yes','Sim, sim.'],['Yes','Sim im'],['Load','Carregar Carregar'],['Load','Carregar caaretgar'],['New Game','Novo jogo Novo jogo'],['He is arriving.','Ele ele ele está chegando.'],['Hello','<unk> olá'],['Japan is aging.','>>pob << O Japão está envelhecendo.'],['Hello','>>por<< Olá']]) {
  assert.strictEqual(quality.inspect(source,target).valid,false,source+' -> '+target);assert.strictEqual(QA.validate(source,target).qaStatus,'fail');pass++;
 }
 for(const [source,target] of [['Yes','Sim'],['hahaha','ha ha ha'],['No, no!','Não, não!'],['Go, go, go!','Vá, vá, vá!'],['はいはいはい','Sim sim sim'],['I had had enough.','Eu já tinha me cansado.'],['Hello [name] [name]','Olá [name] [name]'],['{b}Hello{/b}','{b}Olá{/b}']]) {
  assert.strictEqual(quality.inspect(source,target).valid,true,source+' -> '+target);pass++;
 }
 const tm=new TranslationMemory2(path.join(root,'memory.sqlite'));
 assert.deepStrictEqual(quality.inspect('You can go.', 'Você você pode ir.', 'pt-BR').issues, ['REPEATED_PORTUGUESE_PRONOUN']);pass++;
 assert(quality.inspect('You, you can go.', 'Você, você pode ir.', 'pt-BR').valid);pass++;
 assert(quality.inspect('Hi!\\nSee you.', 'Olá!', 'pt-BR').issues.includes('MISSING_ESCAPED_LINE_BREAK'));pass++;
 assert.equal(quality.normalize('Huh…\\nO-Okay…', 'Huh...\\nO-Tudo bem...', 'pt-BR'), 'Hã...\\nT-tudo bem...');pass++;
 assert.equal(quality.normalize('Nn…', 'Não...', 'pt-BR'), 'Hum...');pass++;
 assert.equal(quality.normalize('No.', 'Não.', 'pt-BR'), 'Não.');pass++;
 assert.equal(quality.normalize('Owned', 'De propriedade', 'es'), 'De propriedade');pass++;
 for(const [source, target] of [
  ['The bridge is closed.', 'Die Brücke ist geschlossen. Die Brücke ist geschlossen.'],
  ['The bridge is closed.', '今日この橋は通行できません。今日この橋は通行できません。'],
  ['The bridge is closed.', 'هذا الجسر مغلق الآن. هذا الجسر مغلق الآن.']
 ]) {
  assert(quality.inspect(source,target).issues.includes('REPEATED_SENTENCE'));pass++;
 }
 assert(quality.inspect('Hello', '  ').issues.includes('EMPTY_TRANSLATION'));pass++;
 assert(quality.inspect('Hello', 'Bon\uFFFDour').issues.includes('INVALID_OUTPUT_CHARACTER'));pass++;
 assert(quality.inspect('The bridge is closed. The bridge is closed.',
   'Die Brücke ist geschlossen. Die Brücke ist geschlossen.').valid);pass++;
 assert.strictEqual(tm.store('Load','Carregar Carregar'),false);assert.strictEqual(tm.lookup('Load'),null);pass++;
 assert(tm.hasSqlite,'Native SQLite is required to exercise legacy-cache rejection');
 tm.store('Load','Carregar');tm.db.prepare('UPDATE translations SET translated_text = ?').run('Carregar Carregar');tm.inMemoryStore.clear();
 assert.strictEqual(tm.lookup('Load'),null);assert.strictEqual(tm.db.prepare('SELECT translated_text FROM translations').get().translated_text,'Carregar Carregar');tm.db.close();pass++;
 tm.hasSqlite=false;tm.store('Save','Salvar');for(const value of tm.inMemoryStore.values())value.translated_text='Salvar Salvar';assert.strictEqual(tm.lookup('Save'),null);pass++;
 const cache=require('../../../src/services/cache');
 const cacheWrite=cache.saveNewGlobalTranslations('en','pt',[['Load','Carregar Carregar']], 'repetition-fixture');
 assert.strictEqual(cacheWrite.accepted,0);assert.strictEqual(cacheWrite.rejected,1);pass++;
 const oldDb=cache.getDb();assert(oldDb);
 oldDb.prepare('INSERT OR REPLACE INTO global_cache (lang_key, original, translated) VALUES (?, ?, ?)').run('en|pt|repetition-fixture','Load','Carregar Carregar');
 assert.strictEqual(cache.loadGlobalCacheForLang('en','pt','repetition-fixture').Load,undefined);pass++;
 assert.strictEqual(cache.getCommonTranslation('Load','en','pt',{en_pt:{Load:'Carregar Carregar'}}),null);pass++;
 const Injector=require('../../../src/engines/renpy/renpyInjector');const renpy=path.join(root,'renpy');fs.mkdirSync(path.join(renpy,'game'),{recursive:true});
 const rejected=await new Injector().inject(renpy,[{id:'bad',original:'A traveler arrives.',translated:'Um viajante viajante viajante chega.',type:'dialogue'}]);
 assert.strictEqual(rejected.success,false);assert.strictEqual(rejected.status,'FAILED_QA');assert.deepStrictEqual(fs.readdirSync(path.join(renpy,'game')),[]);pass++;
 const Pipeline=require('../../../src/core/translationPipeline');detector.detect=async()=>({engine:'generic'});
 for(const test of [{name:'bad-provider',source:'A traveler arrives under the purple moon.',target:'Um viajante viajante viajante chega sob a lua roxa.',reject:true},{name:'bad-cache',source:'New traveler arrives.',target:'Um novo viajante chega.',reject:false}]) {
  const dir=path.join(root,test.name);fs.mkdirSync(dir);const file=path.join(dir,'dialogue.txt');fs.writeFileSync(file,test.source);let applied=0,requests=0;
  if(!test.reject)fs.writeFileSync(path.join(dir,'trans_cache.json'),JSON.stringify({sl:'en',tl:'pt-BR',translations:{[test.source]:'Viajante viajante viajante'}}));
  const adapter={async extract(){const text=fs.readFileSync(file,'utf8');return {success:true,count:1,texts:[{id:'one',clean:text,original:text,file,type:'dialogue',tokens:[]}]};},async validate(){return {valid:true};},async apply(dir,texts,map){applied++;fs.writeFileSync(file,map.get('one'));return {success:true,count:1};},async rollback(){throw Error('QA rejection must precede all writes');}};
  translator.translateBatch=async()=>{requests++;return new Map([['one',test.target]]);};
  const result=await new Pipeline({registry:{resolveAdapter:()=>adapter}}).run(dir,{sl:'en',tl:'pt-BR',provider:'google',allowNetworkFallback:false});
  assert.strictEqual(requests,1);
  if(test.reject){assert.strictEqual(result.status,'FAILED_QA');assert.strictEqual(result.appliedCount,0);assert.strictEqual(applied,0);assert.strictEqual(fs.readFileSync(file,'utf8'),test.source);assert.strictEqual(memory.lookup(test.source,{langSource:'en',langTarget:'pt-BR'}),null);}
  else {assert.strictEqual(applied,1);assert.strictEqual(fs.readFileSync(file,'utf8'),test.target);}
  pass++;
 }
 translator.translateBatch=prior.batch;
 const cb=require('../../../src/core/providers/globalCircuitBreaker').getInstance();cb.reset();
 http.get=async()=>({status:200,headers:{},body:JSON.stringify([[['Sim, sim.','Yes']]])});
 await assert.rejects(()=>translator.translateSingle('Yes','en','pt','google'),error=>error.code==='INVALID_TRANSLATION_QUALITY');pass++;
 http.post=async()=>({status:200,headers:{},body:JSON.stringify([[['Carregar Carregar','Load']]])});
 let saved=0;const batch=await translator.translateBatch([{id:'load',clean:'Load'}],'en','pt','google',[],chunk=>{saved+=chunk.length;},{allowProviderFallback:false});
 assert.strictEqual(batch.size,0);assert.strictEqual(batch.rejectedTranslations.length,1);assert.strictEqual(saved,0);pass++;
 const protector=new (require('../../../src/core/quality/codeProtector'))();
 const source='Hello\\nTraveler';
 const {protectedText,tokens}=protector.protect(source);
 http.post=async()=>({status:200,headers:{},body:JSON.stringify([[[
  'Olá'+tokens[0].token+'Viajante',protectedText
 ]]])});
 let savedProtected;
 const protectedBatch=await translator.translateBatch([{id:'dialogue',clean:source,protectedText,tokens}],
  'en','pt','google',[],chunk=>{savedProtected=chunk[0];},{allowProviderFallback:false});
 assert.equal(protectedBatch.get('dialogue'),'Olá\\nViajante');
 assert.deepStrictEqual(protectedBatch.rejectedTranslations,[]);pass++;
 assert.deepStrictEqual(savedProtected,[source,'Olá\\nViajante']);pass++;
 http.post=async()=>({status:200,headers:{},body:JSON.stringify([[['De propriedade','Owned']]])});
 let cachedLabel;
 const labels=await translator.translateBatch([{id:'owned',clean:'Owned'}],'en','pt-BR','google',[],chunk=>{cachedLabel=chunk[0][1];},{allowProviderFallback:false});
 assert.equal(labels.get('owned'),'Em posse');assert.equal(cachedLabel,'Em posse');pass++;
 http.post=async()=>({status:200,headers:{},body:JSON.stringify([[['Weiter','Different source']]])});
 const mismatched=await translator.translateBatch([{id:'next',clean:'Next'}],'en','de','google',[],null,{allowProviderFallback:false});
 assert.equal(mismatched.size,0);assert.equal(mismatched.pendingTranslations[0].reason,'GOOGLE_SEGMENT_ALIGNMENT');pass++;
 http.post=async()=>({status:200,headers:{},body:JSON.stringify([[['Weiter [|] ','Next [|] Back']]])});
 const missing=await translator.translateBatch([{id:'next',clean:'Next'},{id:'back',clean:'Back'}],'en','de','google',[],null,{allowProviderFallback:false});
 assert.equal(missing.size,0);assert.equal(missing.pendingTranslations.length,2);pass++;
 const protectedSource='Hello {name}, welcome!';
 const protectedRow={id:'greeting',clean:protectedSource,original:protectedSource,
  ...protector.protect(protectedSource)};
 const retryProtected=require('../../../src/translation/protectedTextRetry').retryProtectedText;
 const protectedResult=await retryProtected(protectedRow,async parts=>{
  assert(parts.every(part=>!part.clean.includes('⟦OT_')));
  return new Map(parts.map((part,index)=>[part.id,index===0?'Olá':', seja bem-vindo!']));
 });
 assert.equal(protectedResult.translated,'Olá {name}, seja bem-vindo!');pass++;
 assert.equal(await retryProtected(protectedRow,async()=>new Map()),null);pass++;
 cb.reset();
 let papagoCalls=0,papagoSaved=0;
 const papagoRows=Array.from({length:plan.BATCH_TEXTS+10},(_,index)=>({id:'p'+index,clean:'Line number '+index}));
 http.post=async request=>{
  papagoCalls++;
  if(papagoCalls===1){
   const source=new URLSearchParams(request.body).get('text');
   return {status:200,headers:{},body:JSON.stringify({translatedText:source.replaceAll('Line number','Linha número')})};
  }
  cb.recordError('papago',{type:'RATE_LIMITED',statusCode:429,retryAfterMs:60000,message:'temporary'});
  throw Object.assign(new Error('Provider blocked'),{blocked:true});
 };
 const paused=await translator.translateBatch(papagoRows,'en','pt','papago',[],
  chunk=>{papagoSaved+=chunk.length;},{allowProviderFallback:false});
 assert.equal(paused.rateLimited,true);
 assert.equal(paused.size,plan.BATCH_TEXTS);
 assert.equal(papagoSaved,plan.BATCH_TEXTS);
 assert(papagoCalls<=3,'A blocked queue must stop scheduling requests');
 assert.equal(paused.pendingTranslations.length,10);pass++;
 cb.reset();
 let timeoutCalls=0;
 http.post=async()=>{timeoutCalls++;throw Object.assign(new Error('Timed out'),{code:'ETIMEDOUT'});};
 const timeoutResult=await translator.translateBatch([{id:'timeout',clean:'Visible source text'}],
  'en','pt','papago',[],null,{allowProviderFallback:false});
 assert.equal(timeoutResult.size,0);
 assert.equal(timeoutCalls,1,'A network error must not trigger per-item retries');
 assert.equal(timeoutResult.pendingTranslations.length,1);pass++;
 cb.reset();
 let detectedSource;
 http.post=async request=>{
  const fields=new URLSearchParams(request.body);detectedSource=fields.get('source');
  return {status:200,headers:{},body:JSON.stringify({translatedText:fields.get('text')})};
 };
 const identical=await translator.translateBatch([{id:'spanish',clean:'El viajero necesita agua.'}],
  'auto','pt','papago',[],null,{allowProviderFallback:false});
 assert.equal(detectedSource,'auto');
 assert.equal(identical.size,0);
 assert.deepStrictEqual(identical.unchangedIds,['spanish']);pass++;
 await translator.translateBatch([{id:'spanish',clean:'El viajero necesita agua.'}],
  'es','pt','papago',[],null,{allowProviderFallback:false});
 assert.equal(detectedSource,'es');pass++;
 cb.reset();
 const pivotRequests=[];
 http.post=async request=>{
  const fields=new URLSearchParams(request.body);
  const pair=fields.get('source')+'>'+fields.get('target');pivotRequests.push(pair);
  const response=pair==='auto>pt'
   ? {srcLangType:'es',translatedText:fields.get('text')}
   : {translatedText:pair==='es>en'?'The traveler needs water.':'O viajante precisa de água.'};
  return {status:200,headers:{},body:JSON.stringify(response)};
 };
 assert.equal(await translator.translatePapagoSingle('El viajero necesita agua.','es','pt-BR',true),
  'O viajante precisa de água.');
 assert.deepStrictEqual(pivotRequests,['es>en','en>pt']);pass++;
 pivotRequests.length=0;
 assert.equal(await translator.translatePapagoSingle('El viajero necesita agua.','auto','pt',true),
  'O viajante precisa de água.');
 assert.deepStrictEqual(pivotRequests,['auto>pt','es>en','en>pt']);pass++;
 let noChangeCalls=0;
 http.post=async request=>{noChangeCalls++;return {status:200,headers:{},body:JSON.stringify({translatedText:new URLSearchParams(request.body).get('text')})};};
 await assert.rejects(()=>translator.translatePapagoSingle('El viajero necesita agua.','es','pt',true),/unchanged source/);
 assert.equal(noChangeCalls,1);pass++;
 const failedInputs=[];
 http.post=async request=>{
  failedInputs.push(new URLSearchParams(request.body).get('text'));
  throw Object.assign(new Error('HTTP 400 de papago'),{statusCode:400});
 };
 const failedBatch=await translator.translateBatch([
  {id:'bad-one',clean:'Synthetic first sentence.'},
  {id:'bad-two',clean:'Synthetic second sentence.'}
 ],'auto','pt','papago',[],null,{allowProviderFallback:false});
 assert.deepStrictEqual(failedBatch.attemptedIds.sort(),['bad-one','bad-two']);
 assert.equal(failedInputs.length,2);
 assert.equal(failedBatch.size,0);pass++;
 const groupedRequests=[];
 http.post=async request=>{
  const fields=new URLSearchParams(request.body),pair=fields.get('source')+'>'+fields.get('target');
  groupedRequests.push(pair);
  assert(['ja>en','en>pt'].includes(pair));
  const translatedText=fields.get('text').replace(/こんにちは/g,'Hello').replace(pair==='en>pt'?/Hello/g:/$^/g,'Olá');
  return {status:200,headers:{},body:JSON.stringify({translatedText})};
 };
 const grouped=await translator.translateBatch(Array.from({length:10},(_,i)=>({id:'jp'+i,clean:'こんにちは '+i})),
  'auto','pt','papago',[],null,{allowProviderFallback:false});
 assert.equal(groupedRequests.length,2*Math.ceil(10/plan.BATCH_TEXTS),'Ten Japanese texts use bounded batches and two pivot stages each');
 assert.equal(grouped.size,10);assert.equal(grouped.get('jp9'),'Olá 9');pass++;
 const mixedRequests=[];
 http.post=async request=>{
  const fields=new URLSearchParams(request.body),text=fields.get('text');
  mixedRequests.push(text);
  const translatedText={
   'The bridge is closed.':'A ponte está fechada.',
   'El viajero necesita agua.':'O viajante precisa de água.',
   'Continuar':'Continuar'
  }[text];
  assert(translatedText,'Auto detection must receive one source at a time');
  return {status:200,headers:{},body:JSON.stringify({translatedText})};
 };
 const mixed=await translator.translateBatch([
  {id:'english',clean:'The bridge is closed.'},
  {id:'spanish',clean:'El viajero necesita agua.'},
  {id:'portuguese',clean:'Continuar'}
 ],'auto','pt','papago',[],null,{allowProviderFallback:false});
 assert.equal(mixedRequests.length,3);
 assert.equal(mixed.get('english'),'A ponte está fechada.');
 assert.equal(mixed.get('spanish'),'O viajante precisa de água.');
 assert.equal(mixed.has('portuguese'),false,'Unchanged text still needs independent evidence');
 assert.deepStrictEqual(mixed.unchangedIds,['portuguese']);pass++;
 cb.reset();let googleRequests=0;
 http.post=async request=>{
  if(request.providerKey==='google:gtx'){
   googleRequests++;
   return {status:302,headers:{},body:'CAPTCHA'};
  }
  const fields=new URLSearchParams(request.body);
  return {status:200,headers:{},body:JSON.stringify({translatedText:fields.get('text').replace('Hello traveler','Olá, viajante')})};
 };
 const fallback=await translator.translateBatch([
  {id:'translated',clean:'Hello traveler'},{id:'same',clean:'Existing label'}
 ],'auto','pt','multi',[],null,{allowProviderFallback:true});
 assert.equal(googleRequests,1);
 assert.equal(fallback.rateLimited,false);
 assert.equal(fallback.get('translated'),'Olá, viajante');
 assert.equal(fallback.has('same'),false);
 assert.deepStrictEqual(fallback.unchangedIds,['same']);
 assert.equal(cb.getProviderHealth('google:gtx').state,'RATE_LIMITED');pass++;
 console.log(`pass=${pass} fail=0`);
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
 detector.detect=prior.detect;translator.translateBatch=prior.batch;http.get=prior.get;http.post=prior.post;
 require('../../../src/services/cache').closeDb();if(memory.db)memory.db.close();fs.rmSync(root,{recursive:true,force:true});
});

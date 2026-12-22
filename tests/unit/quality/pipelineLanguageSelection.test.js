"use strict";
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'opent-pipeline-language-'));
global.DATA_DIR=path.join(temp,'state');global.ROOT=path.resolve(__dirname, '../../..');global.log=()=>{};
const Pipeline=require('../../../src/core/translationPipeline');
const detector=require('../../../src/core/detection/engineDetector');
const translator=require('../../../src/translation/translator');
const oldDetect=detector.detect,oldBatch=translator.translateBatch;
const file=path.join(temp,'dialogue.txt');
let calls=0;
const adapter={
 async extract(){
  const text=fs.readFileSync(file,'utf8');
  const texts=[
   {id:'one',clean:text,original:text,file,type:'dialogue',tokens:[]},
   {id:'code',original:'const gameVersion = 2;',file:'nested/game.js'},
   {id:'docs',original:'Installation instructions',file:'nested/README.md'}
  ];
  return {success:true,count:texts.length,texts};
 },
 getCapabilities(){return {};},
 async validate(){return {valid:true};},
 async apply(dir,texts,translations){assert.deepStrictEqual(texts.map(row=>row.id),['one']);assert(translations.has('one'));fs.writeFileSync(file,translations.get('one'));return {success:true,count:1,modifiedFiles:[file]};},
 async rollback(){return {success:true};}
};
(async()=>{
 detector.detect=async()=>({engine:'generic'});
 translator.translateBatch=async(texts,sl,tl,provider,glossary,callback,options)=>{
  calls++;assert.strictEqual(provider,'google');assert.strictEqual(options.allowProviderFallback,false);
  assert.strictEqual(texts.length,1);
  assert.strictEqual(texts[0].clean,'An unfamiliar traveler arrives at dawn.');
  return new Map([['one','Um viajante desconhecido chega ao amanhecer.']]);
 };
 fs.writeFileSync(file,'An unfamiliar traveler arrives at dawn.');
 const pipeline=new Pipeline({registry:{resolveAdapter:()=>adapter}});
 const preview=await pipeline.dryRun(temp);
 assert.strictEqual(preview.totalStrings,1);
 assert.deepStrictEqual(preview.extractionReview,{
  candidates:3,accepted:1,excluded:2,reasons:{CODE_STATEMENT:1,DOCUMENTATION:1}
 });
 const {reviewExtraction}=require('../../../src/translation/extraction/reviewExtraction');
 const dialogue={id:'script-line',original:'紅英，你醒了嗎？',file:'nested/game.rpy'};
 assert.strictEqual(reviewExtraction({success:true,texts:[dialogue]}).texts[0],dialogue);
 assert.strictEqual(reviewExtraction({success:true,texts:[dialogue,dialogue]}).status,'INVALID_EXTRACTION_RECORDS');
 assert.strictEqual(reviewExtraction({success:true,texts:[{id:'url',original:'res://scene.tscn'}]}).status,'NO_DISPLAY_TEXT_FOUND');
 const runtime = await pipeline.run(temp,{sl:'en',tl:'pt-BR',provider:'google',allowNetworkFallback:false,
  runtimeRequired:true,runtimeVerified:true});
 assert.equal(runtime.certificate.runtimeStatus,'UNVERIFIED');
 assert.equal(runtime.certificate.verification.verified,true);
 assert.strictEqual(calls,1);assert.strictEqual(fs.readFileSync(file,'utf8'),'Um viajante desconhecido chega ao amanhecer.');
 const second='Another visitor waits outside the gate.';
 const original='A new guard watches the eastern road.';
 const output='Um novo guarda vigia a estrada leste.';
 let requests=0;
 const rows=[{id:'valid',clean:original,original},{id:'repeat',clean:second,original:second}];
 const mixed={
  async extract(){return {success:true,count:2,texts:rows};},
  async validate(){return {valid:true};},
  async apply(dir,texts,map){
   assert.equal(map.get('valid'),output);
   assert.equal(map.has('repeat'),false);
   return {success:true,count:1};
  }
 };
 translator.translateBatch=async(items,sl,tl,provider)=>{
  assert.equal(provider,'google');
  assert.deepStrictEqual(items.map(row=>row.id),requests++ ? ['repeat'] : ['valid','repeat']);
  return Object.assign(new Map(items.length===2 ? [['valid',output]] : []),
   {rejectedTranslations:[{id:'repeat',issues:['MISSING_PROTECTED_TOKEN']}]});
 };
 const partial=await new Pipeline({registry:{resolveAdapter:()=>mixed}})
  .run(temp,{sl:'en',tl:'pt-BR',provider:'google',allowNetworkFallback:false,allowPartial:true});
 assert.equal(requests,1);
 assert.equal(partial.appliedCount,1);
 assert.equal(partial.pending,1);
 translator.translateBatch=async()=>new Map([
  ['valid',output],['repeat','Outra pessoa { aguarda do lado de fora.']
 ]);
 const quarantined=await new Pipeline({registry:{resolveAdapter:()=>mixed}})
  .run(temp,{sl:'en',tl:'pt-BR',provider:'google',allowNetworkFallback:false,allowPartial:true});
 assert.equal(quarantined.appliedCount,1,'Valid entries survive unrelated structural failures');
 assert.equal(quarantined.pending,1,'Rejected entries are excluded from coverage');
 let invalidApplied=false;
 const invalidOnly={...mixed,
  async extract(){return {success:true,count:1,texts:[{id:'repeat',clean:'An unfamiliar alchemist waits near a distant tower.',original:'An unfamiliar alchemist waits near a distant tower.'}]};},
  async apply(){invalidApplied=true;throw Error('Invalid output must not be applied');}};
 translator.translateBatch=async()=>new Map([['repeat','Outra pessoa { aguarda do lado de fora.']]);
 const rejectedAll=await new Pipeline({registry:{resolveAdapter:()=>invalidOnly}})
  .run(temp,{sl:'en',tl:'pt-BR',provider:'google',allowNetworkFallback:false});
 assert.equal(rejectedAll.status,'FAILED_QA');assert.equal(invalidApplied,false);
 requests=0;
 translator.translateBatch=async(_items,_sl,_tl,provider)=>{
  assert.equal(provider,'google');
  requests++;
  return Object.assign(new Map(),{rateLimited:true,fallbackAttempted:true});
 };
 const limited=await new Pipeline({registry:{resolveAdapter:()=>mixed}})
  .run(temp,{sl:'en',tl:'pt-BR',provider:'google',allowProviderFallback:true,allowNetworkFallback:false});
 assert.equal(requests,1,'The pipeline must not repeat the translator fallback');
 assert.equal(limited.status,'INCOMPLETE_RATE_LIMITED');
 const rpg=path.join(temp,'rpg-retry');
 fs.mkdirSync(path.join(rpg,'data'),{recursive:true});
 const database=path.join(rpg,'data','System.json');
 fs.writeFileSync(database,JSON.stringify({gameTitle:'A traveler arrives at the village.'}));
 const Rpg=require('../../../src/engines/rpgmaker/rpgMakerAdapter');
 const native=require('../../../src/engines/rpgmaker/nativeTextData');
 const rpgAdapter=new Rpg();
 const sources=native.extract(rpg).texts;
 assert(rpgAdapter.backupManager.createSessionBackup(rpg,[database],
  {engine:'rpgmaker',sessionId:'original-source'}).success);
 const translated='Um viajante chega à aldeia.';
 require('../../../src/core/quality/translationMemory').store(sources[0].clean,translated,
  {langSource:'auto',langTarget:'pt'});
 native.apply(rpg,sources,new Map([[sources[0].id,translated]]));
 const retrySource=await rpgAdapter.extract(rpg,{sl:'auto',tl:'pt',reuseAppliedSource:true});
 assert.equal(retrySource.texts[0].original,sources[0].original);
 assert.equal(retrySource.texts[0].appliedTranslation,translated);
 assert.equal((await rpgAdapter.extract(rpg)).texts[0].original,translated);
 const before=fs.readFileSync(database);
 assert.equal(native.apply(rpg,retrySource.texts,new Map([[sources[0].id,translated]])).count,0);
 assert.deepStrictEqual(fs.readFileSync(database),before);
 fs.writeFileSync(database,JSON.stringify({gameTitle:'A different updated scene.'}));
 assert.equal((await rpgAdapter.extract(rpg,{sl:'auto',tl:'pt',reuseAppliedSource:true})).texts[0].appliedTranslation,undefined);
 console.log('pass=11 fail=0');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
 detector.detect=oldDetect;translator.translateBatch=oldBatch;
 require('../../../src/services/cache').closeDb();const memory=require('../../../src/core/quality/translationMemory');if(memory.db)memory.db.close();
 fs.rmSync(temp,{recursive:true,force:true});
});

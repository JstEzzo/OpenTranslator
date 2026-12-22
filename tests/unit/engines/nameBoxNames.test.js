"use strict";
// Audit 2026-12-14: "\n<Name>" name boxes (YEP_MessageCore) kept the speaker's
// name in the source language in every line: the services read "<Name>" as
// an HTML tag. Synthetic texts only.
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'opent-namebox-'));
global.DATA_DIR=path.join(temp,'state');global.ROOT=path.resolve(__dirname, '../../..');global.log=()=>{};
const CodeProtector=require('../../../src/core/quality/codeProtector');
const NameBox=require('../../../src/translation/nameBoxNames');
const Pipeline=require('../../../src/core/translationPipeline');
const detector=require('../../../src/core/detection/engineDetector');
const translator=require('../../../src/translation/translator');
const protector=new CodeProtector('rpgmaker');
const SOPHIE='\u30bd\u30d5\u30a3\u30fc',VILLAGER='\u6751\u4eba',LINE='\u4eca\u65e5\u306f\u6674\u308c\u3067\u3059\u3002';
const row=(id,original,extra={})=>{const p=protector.protect(original,'rpgmaker');return {id,original,clean:p.protectedText,tokens:p.tokens,file:'data/Map001.json',...extra};};
let passed=0;const check=(name,fn)=>Promise.resolve().then(fn).then(()=>{passed++;console.log('  ok   '+name);});
(async()=>{
 await check('the protector keeps the whole name box as one marker',()=>{
  const p=protector.protect('\\n<'+SOPHIE+'>'+LINE,'rpgmaker');
  assert.deepStrictEqual(p.tokens.map(t=>t.type),['RPGM_NAMEBOX']);
  assert.strictEqual(p.tokens[0].raw,'\\n<'+SOPHIE+'>');
  assert(!p.protectedText.includes(SOPHIE),'the name must not reach the services inside the line');
 });
 await check('a name shown through a code is not a name to translate',()=>{
  assert.strictEqual(NameBox.collect([row('c','\\n<\\N[1]>')]).size,0);
 });
 await check('the pipeline puts one translation of each name in every line',async()=>{
  const texts=[
   row('line','\\n<'+SOPHIE+'>'+LINE),
   row('alone','\\n<'+SOPHIE+'>'),
   // The pipeline's rows keep the raw codes in `clean` (the markers come
   // from the protector only when the adapter prepares them).
   {...row('rawAlone','\\n<'+SOPHIE+'>\u301c\u266a'),clean:'\\n<'+SOPHIE+'>\u301c\u266a'},
   // A message block: two lines in the file, one line (spaces) in `clean`,
   // which is what the re-read after applying compares.
   {...row('block','\u301c\u266a\n\\n<'+SOPHIE+'>'),clean:'\u301c\u266a \\n<'+SOPHIE+'>'},
   row('center','\\nc<'+VILLAGER+'>'),
   row('code','\\n<\\N[1]>'),
   {id:'actor',original:SOPHIE,clean:SOPHIE,tokens:[],file:'data/Actors.json',category:'actors.name'}
  ];
  let applied=null;
  const adapter={codeProtector:protector,
   async extract(){return {success:true,count:texts.length,texts};},
   getCapabilities(){return {};},async validate(){return {valid:true};},
   async apply(dir,rows,map){applied=new Map(map);return {success:true,count:map.size,modifiedFiles:[]};},
   async rollback(){return {success:true};}};
  const old={detect:detector.detect,batch:translator.translateBatch};
  detector.detect=async()=>({engine:'rpgmaker_mv'});
  const answers=new Map([[SOPHIE,'Sophie'],[VILLAGER,'Alde\u00e3o']]);
  translator.translateBatch=async rows=>new Map(rows.map(r=>[r.id,answers.get(r.clean)||String(r.clean).replace(LINE,'Hoje est\u00e1 ensolarado.')]));
  try{
   const pipeline=new Pipeline({registry:{resolveAdapter:()=>adapter}});
   await pipeline.run(temp,{sl:'ja',tl:'pt-BR',provider:'google',allowPartial:true,allowNetworkFallback:false});
  }finally{detector.detect=old.detect;translator.translateBatch=old.batch;}
  assert(applied,'apply must run');
  assert.strictEqual(applied.get('line'),'\\n<Sophie>Hoje est\u00e1 ensolarado.');
  assert.strictEqual(applied.get('alone'),'\\n<Sophie>');
  assert.strictEqual(applied.get('rawAlone'),'\\n<Sophie>\u301c\u266a');
  assert.strictEqual(applied.get('block'),'\u301c\u266a \\n<Sophie>');
  assert.strictEqual(applied.get('center'),'\\nc<Alde\u00e3o>');
  assert(!applied.has('code')||applied.get('code')==='\\n<\\N[1]>');
 });
 console.log(`pass=${passed} fail=0`);
})().catch(e=>{console.error('  FAIL',e&&e.stack||e);process.exitCode=1;});

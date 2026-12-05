"use strict";
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process');
const Quality=require('../core/translationQuality');
const Placeholders=require('../core/placeholderIntegrityValidator');
async function translateDirect(texts,sl,tl,glossary,onBatch,options={}) {
  if(!/^pt(?:[-_]br)?$/i.test(tl) && !(options.internalPivotTarget===true && tl==='en')) throw new Error('The installed local models currently target Portuguese only.');
  const data=global.DATA_DIR || path.join(global.ROOT || path.resolve(__dirname,'../..'),'data');
  const configPath=options.localTranslationConfig || path.join(data,'local-translation.json');
  if(!fs.existsSync(configPath)) {const error=new Error('Local translation models are not configured on this computer.');error.code='LOCAL_TRANSLATOR_NOT_CONFIGURED';throw error;}
  const config=JSON.parse(fs.readFileSync(configPath,'utf8').replace(/^\uFEFF/,''));
  const directory=path.join(data,'local-jobs',crypto.randomUUID());fs.mkdirSync(directory,{recursive:true});
  const request=path.join(directory,'request.json'),response=path.join(directory,'response.json');
  fs.writeFileSync(request,JSON.stringify({texts,glossary,sourceLanguage:sl,
    targetLanguage:/^pt(?:[-_]br)?$/i.test(tl)?'pt-BR':tl,decodeProfile:options.decodeProfile}));
  const python=config.python || require('../utils/pythonResolver').resolvePythonBinary();
  const worker=path.resolve(__dirname,'../../resources/local_translation_worker.py');
  let diagnostic='';
  const exit=await new Promise((resolve,reject)=>{
    const child=spawn(python,[worker,'--request',request,'--response',response,'--config',configPath],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    const cancellation=setInterval(()=>{if(require('../core/shutdownCoordinator').isShuttingDown())child.kill();},100);
    cancellation.unref();
    child.on('error',error=>{clearInterval(cancellation);reject(error);});
    child.stdout.on('data',buffer=>{if(global.log)global.log('info','[Local translation] '+buffer.toString().trim());});
    child.stderr.on('data',buffer=>{diagnostic=(diagnostic+buffer.toString()).slice(-4000);});
    child.on('close',code=>{clearInterval(cancellation);resolve(code);});
  });
  if(require('../core/shutdownCoordinator').isShuttingDown()){const error=new Error('Local translation cancelled during shutdown; generated cache entries are preserved.');error.code='TRANSLATION_CANCELLED';throw error;}
  if(!fs.existsSync(response))throw new Error('Local translation worker failed: '+diagnostic);
  const result=JSON.parse(fs.readFileSync(response,'utf8'));
  if(exit!==0 || result.error)throw new Error(result.error || diagnostic);
  const originals=new Map(texts.map(text=>[text.id,text.clean || text.original]));
  const approved=new Map();const pending=[...(result.pending||[])];
  for(const text of result.translations || []) {
    const check=Quality.inspect(originals.get(text.id),text.translated,tl);
    const placeholders=Placeholders.validate(originals.get(text.id),text.translated);
    if(check.valid && placeholders.valid)approved.set(text.id,text.translated);else pending.push({id:text.id,reason:[...check.issues,...(placeholders.valid?[]:['PLACEHOLDER_MISMATCH'])].join(', ')});
  }
  approved.pendingTranslations=pending;approved.localStats=result.stats;
  if(onBatch && approved.size)onBatch([...approved].map(([id,value])=>[originals.get(id),value]));
  fs.writeFileSync(path.join(directory,'status.json'),JSON.stringify({status:pending.length?'PARTIAL':'PROCESSED',translated:approved.size,pending,stats:result.stats},null,2));
  return approved;
}

const retryable = new Set(['REPEATED_TRANSLATION', 'REPEATED_PORTUGUESE_PRONOUN', 'REPEATED_SHORT_LABEL',
  'REPEATED_SENTENCE', 'MODEL_OUTPUT_REQUIRES_REVIEW', 'MODEL_OUTPUT_UNCHANGED', 'MISSING_SENTENCE']);

async function translateWithRecovery(texts, sl, tl, glossary, onBatch, options) {
  const approved = await translateDirect(texts, sl, tl, glossary, null, options);
  const reasons = new Map(approved.pendingTranslations.map(entry => [entry.id, entry.reason]));
  // The worker batches and deduplicates segments. Retry each eligible row at
  // most once so an unchanged prefix cannot starve later rows on every run.
  const retry = texts.filter(row => reasons.get(row.id)?.split(', ').every(reason => retryable.has(reason)));
  if (retry.length) {
    try {
      const recovered = await translateDirect(retry, sl, tl, glossary, null, { ...options, decodeProfile: 'recovery-v1' });
      const remaining = new Map(recovered.pendingTranslations.map(entry => [entry.id, entry.reason]));
      for (const row of retry) {
        if (recovered.has(row.id)) {
          approved.set(row.id, recovered.get(row.id));
          reasons.delete(row.id);
        } else reasons.set(row.id, remaining.get(row.id) || reasons.get(row.id));
      }
      approved.localStats.recovery = { attempted: retry.length, approved: recovered.size, stats: recovered.localStats };
    } catch (error) {
      if (error.code === 'TRANSLATION_CANCELLED') throw error;
      approved.localStats.recovery = { attempted: retry.length, approved: 0, status: 'RECOVERY_WORKER_FAILED' };
      global.log?.('warn', 'Local Marian recovery pass failed; prior results were retained.');
    }
  }
  approved.pendingTranslations = [...reasons].map(([id, reason]) => ({ id, reason }));
  if (onBatch && approved.size) {
    const originals = new Map(texts.map(text => [text.id, text.clean || text.original]));
    onBatch([...approved].map(([id, value]) => [originals.get(id), value]));
  }
  return approved;
}
async function translateBatch(texts,sl,tl,glossary,onBatch,options={}) {
  if(!/^pt(?:[-_]br)?$/i.test(tl))throw new Error('The installed local models currently target Portuguese only.');
  const data=global.DATA_DIR||path.join(global.ROOT||path.resolve(__dirname,'../..'),'data');
  const configPath=options.localTranslationConfig||path.join(data,'local-translation.json');
  if(!fs.existsSync(configPath))return translateDirect(texts,sl,tl,glossary,onBatch,options);
  const config=JSON.parse(fs.readFileSync(configPath,'utf8').replace(/^\uFEFF/,''));
  const pivot=texts.filter(t=>/^(zh)(?:[-_]|$)/i.test(t.sourceLanguage||sl||''));
  if(!pivot.length)return translateWithRecovery(texts,sl,tl,glossary,onBatch,options);
  if(config.models?.zh?.outputLanguage!=='en') {const error=new Error('A local Chinese model is required; Japanese is not a substitute.');error.code='LOCAL_CHINESE_MODEL_NOT_CONFIGURED';throw error;}
  const pivotIds=new Set(pivot.map(t=>t.id));
  const first=await translateDirect(pivot,'zh','en',glossary,null,{...options,internalPivotTarget:true});
  const pending=[...(first.pendingTranslations||[])],secondRows=texts.filter(t=>!pivotIds.has(t.id));
  for(const row of pivot){const english=first.get(row.id);if(!english||/[\u3040-\u30ff\u3400-\u9fff]/.test(english)){if(!pending.some(t=>t.id===row.id))pending.push({id:row.id,reason:'PIVOT_OUTPUT_REQUIRES_REVIEW'});continue;}secondRows.push({...row,original:english,clean:english,sourceLanguage:'en'});}
  const second=secondRows.length?await translateDirect(secondRows,'auto',tl,glossary,null,options):new Map();
  const sources=new Map(texts.map(t=>[t.id,t.clean||t.original])),approved=new Map();
  pending.push(...(second.pendingTranslations||[]));
  for(const [id,value] of second){const source=sources.get(id),quality=Quality.inspect(source,value),integrity=Placeholders.validate(source,value);if(quality.valid&&integrity.valid)approved.set(id,value);else pending.push({id,reason:'PIVOT_FINAL_QA_REQUIRES_REVIEW'});}
  for(const row of pivot)if(!approved.has(row.id)&&!pending.some(t=>t.id===row.id))pending.push({id:row.id,reason:'TARGET_TRANSLATION_REQUIRES_REVIEW'});
  approved.pendingTranslations=[...new Map(pending.filter(t=>!approved.has(t.id)).map(t=>[t.id,t])).values()];
  approved.localStats={route:'zh-en-pt',pivot:first.localStats,portuguese:second.localStats,externalTextSent:false};
  if(onBatch&&approved.size)onBatch([...approved].map(([id,value])=>[sources.get(id),value]));
  return approved;
}
module.exports={translateBatch};

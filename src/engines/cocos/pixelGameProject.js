'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QA = require('../../core/quality/qaEngine');
const {startApplyContract}=require('../../core/backup/applyContract');
const FILE = 'Resources/data/project.json';
const IV = Buffer.from('A047E93D230A4C62A744B1A4EE857FBA', 'hex');
const ORDER = [11,8,9,10,13,14,15,12,3,0,1,2,5,6,7,4];
const hash = buffer => crypto.createHash('sha256').update(buffer).digest('hex');

function decode(buffer) {
  if (buffer.toString('ascii',0,3) !== 'enc') return buffer;
  const padding = buffer[3];
  if (padding > 15 || (buffer.length-4)%16 || buffer.length < 20) throw Error('Invalid Pixel Game Maker project envelope');
  const result = Buffer.alloc(buffer.length-4);
  let previous = IV;
  for (let offset=4; offset<buffer.length; offset+=16) {
    for (let j=0;j<16;j++) result[offset-4+j]=buffer[offset+ORDER[j]]^previous[j];
    previous=buffer.subarray(offset,offset+16);
  }
  if (padding && result.subarray(result.length-padding).some(value=>value!==0)) throw Error('Invalid project padding');
  return result.subarray(0,result.length-padding);
}
function encode(plain) {
  const padding=(-plain.length)&15;
  const data=Buffer.alloc(plain.length+padding); plain.copy(data);
  const output=Buffer.alloc(data.length+4);output.write('enc');output[3]=padding;
  const inverse=[];ORDER.forEach((value,index)=>{inverse[value]=index;});
  let previous=IV;
  for(let offset=0;offset<data.length;offset+=16){
    for(let j=0;j<16;j++)output[offset+4+j]=data[offset+inverse[j]]^previous[inverse[j]];
    previous=output.subarray(offset+4,offset+20);
  }
  return output;
}
function walkTexts(project, visit) {
  if (!Array.isArray(project.textList)) throw Error('Unsupported Pixel Game Maker textList');
  function walk(rows, keys) {
    rows.forEach((row,index)=>{
      const location=[...keys,index];
      if (row.text && typeof row.text==='object' && !Array.isArray(row.text)) {
        for(const [locale,value] of Object.entries(row.text)) if(typeof value==='string')visit(row,locale,value,[...location,'text',locale]);
      }
      if(Array.isArray(row.children))walk(row.children,[...location,'children']);
    });
  }
  walk(project.textList,['textList']);
}
function read(gameDir) {
  const bytes=fs.readFileSync(path.join(gameDir,FILE));
  const project=JSON.parse(decode(bytes).toString('utf8'));
  if(!Array.isArray(project.textList)||!project.version)throw Error('Not a supported Pixel Game Maker project');
  return {bytes,project};
}
function walkInformation(project, visit) {
  // These fields are shown in the native Game Data menu. Author and locale
  // identifiers are metadata, not translation candidates.
  for(const field of ['title','genre','description']) {
    const value=project.gameInformation?.[field];
    if(typeof value==='string'&&value.trim())visit({name:'Game information'},'metadata',value,['gameInformation',field]);
  }
}
function walkVisible(project,visit){walkTexts(project,visit);walkInformation(project,visit);}
function inspect(project) {
  const warnings=[];let imageCount=0,bitmapFonts=0,enabledPlugins=0;
  function rows(list,visit){for(const row of list||[]){if(row.folder&&Array.isArray(row.children))rows(row.children,visit);else visit(row);}}
  rows(project.imageList,row=>{if(row.filename)imageCount++;});
  rows(project.fontList,row=>{if(row.imageFontFlag)bitmapFonts++;});
  rows(project.pluginList,row=>{if(row.enabled)enabledPlugins++;});
  if(imageCount)warnings.push('Images can contain visible text outside native text tables; image localization is not automatic.');
  if(bitmapFonts)warnings.push('Bitmap fonts require checking glyph coverage for the target language.');
  if(enabledPlugins)warnings.push('Custom plugin-generated text requires runtime verification.');
  return {format:'pixelgamemaker',projectVersion:project.version,initialLocale:project.initialLocale,
    mainLanguage:project.gameInformation?.mainLanguage,imageCount,bitmapFonts,enabledPlugins,warnings,
    completeness:'NATIVE_TEXT_AND_METADATA_ONLY'};
}
function extract(gameDir, protector) {
  const {bytes,project}=read(gameDir), sourceHash=hash(bytes),texts=[];
  walkVisible(project,(row,locale,value,keys)=>{
    if(!value.trim())return;
    const protectedValue=protector.protect(value,'pixelgamemaker');
    texts.push({id:'pgmmv_'+keys.join('/'),file:FILE,keys,locale,label:row.name,
      original:value,clean:value,...protectedValue,sourceHash,format:'pgmmv-text',engine:'cocos2dx'});
  });
  return {success:true,count:texts.length,texts,filesToBackup:[FILE],
    // TextList is a known table, not proof of coverage of images and plugins.
    universeComplete:false,diagnostics:inspect(project),engineVersion:'Pixel Game Maker MV '+project.version};
}
function validate(gameDir,texts,translations,protector) {
  const {bytes,project}=read(gameDir),sourceHash=hash(bytes),known=new Map(),errors=[];
  walkVisible(project,(row,locale,value,keys)=>known.set('pgmmv_'+keys.join('/'),{row,locale,value,keys}));
  const seen=new Set();
  for(const text of texts){
    if(seen.has(text.id)){errors.push('Duplicate translation entry: '+text.id);continue;}seen.add(text.id);
    const value=translations.get(text.id);if(!value||value===text.original)continue;
    const current=known.get(text.id);
    if(text.file!==FILE||text.sourceHash!==sourceHash||!current||current.value!==text.original){errors.push('Pixel Game Maker source changed; extract again before applying');continue;}
    const restored=protector.restore(value,text.tokens||[]);
    if(!restored.valid||QA.validate(text.original,restored.restoredText,{expectedTokens:text.tokens}).qaStatus==='fail')errors.push('Invalid Pixel Game Maker translation: '+text.id);
  }
  return {valid:errors.length===0,errors,warnings:inspect(project).warnings,bytes,project,known};
}
function apply(gameDir,texts,translations,protector,backupManager) {
  const contract=startApplyContract(gameDir,texts);
  const checked=validate(gameDir,texts,translations,protector);
  if(!checked.valid)throw Error(checked.errors.join('; '));
  const {bytes,project,known}=checked,sourceHash=hash(bytes);
  let count=0;
  for(const text of texts){
    const value=translations.get(text.id);if(!value||value===text.original)continue;
    const current=known.get(text.id);
    if(text.file!==FILE||text.sourceHash!==sourceHash||!current||current.value!==text.original)throw Error('Pixel Game Maker source changed; extract again before applying');
    const restored=protector.restore(value,text.tokens||[]);
    if(!restored.valid||QA.validate(text.original,restored.restoredText,{expectedTokens:text.tokens}).qaStatus==='fail')throw Error('Invalid Pixel Game Maker translation');
    if(current.keys[0]==='gameInformation')project.gameInformation[current.keys[1]]=restored.restoredText;
    else current.row.text[current.locale]=restored.restoredText;
    count++;
  }
  if(!count)return contract.finish({success:true,count:0,modifiedFiles:[]});
  const plain=Buffer.from(JSON.stringify(project),'utf8');
  const output=bytes.toString('ascii',0,3)==='enc'?encode(plain):plain;
  if(!decode(output).equals(plain))throw Error('Pixel Game Maker serialization verification failed');
  const filename=path.join(gameDir,FILE);
  const backup=backupManager.createSessionBackup(gameDir,[filename],{engine:'cocos2dx'});
  if(!backup.success)throw Error('Could not back up Pixel Game Maker project');
  if(hash(fs.readFileSync(filename))!==sourceHash)throw Error('Pixel Game Maker project changed during application');
  const temporary=filename+'.opent-'+crypto.randomUUID()+'.tmp';
  try {fs.writeFileSync(temporary,output,{flag:'wx'});fs.renameSync(temporary,filename);}
  finally {if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
  contract.wrote(FILE,output);
  return contract.finish({success:true,count,modifiedFiles:[filename],sessionId:backup.sessionId});
}
module.exports={FILE,decode,encode,read,walkTexts,walkVisible,inspect,extract,validate,apply};

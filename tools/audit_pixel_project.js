'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const Project=require('../src/engines/cocos/pixelGameProject');
const Quality=require('../src/core/translationQuality');
const QA=require('../src/core/qaEngine');
const [gameDir,originalFile,outputDir]=process.argv.slice(2);
if(!gameDir||!originalFile||!outputDir)throw Error('Usage: node tools/audit_pixel_project.js GAME ORIGINAL_JSON OUTPUT_DIR');
const translated=Project.read(gameDir),original=JSON.parse(fs.readFileSync(originalFile,'utf8'));
const before=new Map(),unchanged=[],quality=[],format=[],nonTextChanges=[];
Project.walkTexts(original,(row,locale,text,keys)=>before.set(keys.join('/'),{text,name:row.name}));
let total=0,changed=0;const missing=[];
const controls=text=>text.match(/\\[A-Za-z]+(?:\[[^\]]*\])?/g)||[];
Project.walkTexts(translated.project,(row,locale,text,keys)=>{
 const key=keys.join('/'),source=before.get(key);total++;
 if(!source){missing.push({key,reason:'Not present in original'});return;}
 if(source.text!==text)changed++;else if(/[A-Za-z]{3}/.test(text))unchanged.push({key,name:row.name,text});
 const result=Quality.inspect(source.text,text,'pt');
 if(!result.valid)quality.push({key,source:source.text,translated:text,issues:result.issues});
 const qa=QA.validate(source.text,text);
 const structuralErrors=qa.qaErrors.filter(error=>!error.startsWith('Translation quality rejected:'));
 if(structuralErrors.length||JSON.stringify(controls(source.text))!==JSON.stringify(controls(text)))format.push({key,source:source.text,translated:text,errors:structuralErrors});
 before.delete(key);
});
for(const key of before.keys())missing.push({key,reason:'Missing from translation'});
// Examine every field, allowing changes only to the native text table strings.
function compare(a,b,keys=[]){
 if(a===b)return;
 if(typeof a!==typeof b||a===null||b===null){nonTextChanges.push(keys.join('/'));return;}
 if(typeof a!=='object'){
  if(!(keys[0]==='textList'&&keys.at(-2)==='text'))nonTextChanges.push(keys.join('/'));
  return;
 }
 const names=new Set([...Object.keys(a),...Object.keys(b)]);
 for(const key of names){if(!(key in a)||!(key in b))nonTextChanges.push([...keys,key].join('/'));else compare(a[key],b[key],[...keys,key]);}
}
compare(original,translated.project);
const report={gameDir,total,changed,unchangedEnglishCandidates:unchanged.length,missing,formatIssues:format.length,qualityIssues:quality.length,
 nonTextChanges,sha256:crypto.createHash('sha256').update(translated.bytes).digest('hex'),unchanged,format,quality,
 limitations:['Image, video and native runtime text are not proven translated by this table audit.','Unchanged names and identifiers are candidates for review, not automatically missing translations.']};
fs.mkdirSync(outputDir,{recursive:true});
fs.writeFileSync(path.join(outputDir,'audit.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({total,changed,unchanged:unchanged.length,missing:missing.length,format:format.length,quality:quality.length,nonTextChanges:nonTextChanges.length,
 unchangedSample:unchanged.slice(0,30),qualitySample:quality.slice(0,6)},null,2));

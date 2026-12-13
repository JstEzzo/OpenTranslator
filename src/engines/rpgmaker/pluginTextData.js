"use strict";
const { replaceFile } = require('../../utils/replaceFile');
const fs=require('fs'),path=require('path');
// Explicit plugin schemas prevent asset paths, script expressions and IDs from being translated.
const SCHEMAS={AnotherNewGame:[['anotherDataList','$json','*','$json','name']]};
function load(root){const directory=fs.existsSync(path.join(root,'www','js','plugins.js'))?path.join(root,'www'):root;const file=path.join(directory,'js','plugins.js');if(!fs.existsSync(file))return null;const source=fs.readFileSync(file,'utf8'),start=source.indexOf('['),end=source.lastIndexOf(']');if(start<0||end<start)throw Error('Unsupported plugin index');const plugins=JSON.parse(source.slice(start,end+1));if(!Array.isArray(plugins))throw Error('Unsupported plugin index');return{file,source,start,end,plugins};}
// "$split", separator, index: one piece of a "a|b|c" or "a,b,c" value.
function read(value,keys){for(let i=0;i<keys.length;i++){const key=keys[i];if(key==='$split'){value=String(value).split(keys[i+1])[keys[i+2]];i+=2;}else value=key==='$json'?JSON.parse(value):value[key];}return value;}
const SPLIT_SAFE={'|':'\uff5c',',':'\u3001'};
function update(value,keys,replacement){if(!keys.length)return replacement;const [key,...rest]=keys;if(key==='$split'){const [sep,n]=rest;const pieces=String(value).split(sep);if(pieces[n]===undefined)throw Error('Plugin parameter source changed');pieces[n]=String(replacement).split(sep).join(SPLIT_SAFE[sep]||' ');return pieces.join(sep);}if(key==='$json')return JSON.stringify(update(JSON.parse(value),rest,replacement));value[key]=update(value[key],rest,replacement);return value;}
const SOURCE_SCRIPT=/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff66-\uff9f\uac00-\ud7af]/;
// Audit 2026-12-13: values such as "item|<label>|icon_bag|<help>" (menu slots)
// and "<morning>,<noon>,<night>" under a plural display name (phaseNames) were
// kept whole as game keys. Their pieces in the game's script are text.
function splitPieces(text,field,verify){
  const Annotations=require('./pluginAnnotations');
  const piece=p=>verify?/\p{L}/u.test(p):SOURCE_SCRIPT.test(p);
  if(text.includes('|')){const pieces=text.split('|');if(pieces.some(p=>/^[A-Za-z_][\w.-]*$/.test(p))&&pieces.some(piece))return['|',pieces];}
  const last=Annotations.words(field).at(-1);
  if(['names','labels','titles','words','texts'].includes(last)&&/[,]/.test(text)){const pieces=text.split(',');if(pieces.some(piece))return[',',pieces];}
  return null;
}
// Audit 2026-12-10: only AnotherNewGame had a schema, so menu labels, help
// lines and warnings of every other plugin stayed in the source language.
// Parameters declared as text whose name says "shown text" are extracted for
// any plugin; files, numbers, select keywords and values the game's logic
// looks up by text (options.gameKeys) are left alone.
function annotated(root,index,plugin,i,rows,seen,gameKeys,verify){
  const Annotations=require('./pluginAnnotations');
  const declared=Annotations.load(root,plugin.name);
  for(const [name,value] of Object.entries(plugin.parameters||{})){
    Annotations.walkValue(value,declared?.params.get(name),name,[i,'parameters',name],declared?.structs||new Map(),(text,keys,field,type,siblings)=>{
      const split=typeof text==='string'?splitPieces(text,field,verify):null;
      if(split){
        const [sep,pieces]=split;
        pieces.forEach((piece,n)=>{
          if(!piece.trim()||!(verify?/\p{L}/u.test(piece):SOURCE_SCRIPT.test(piece))||(!verify&&gameKeys&&gameKeys.has(piece.trim())))return;
          const pieceKeys=keys.concat('$split',sep,n),id='plugins.js:'+JSON.stringify(pieceKeys);
          if(seen.has(id))return;
          seen.add(id);
          rows.push({id,file:'js/plugins.js',keys:pieceKeys,original:piece,clean:piece.trim(),nativeKind:'pluginParameter',escapeParts:[],
            category:'plugin.parameter',context:'Plugin text (one item of a list): '+plugin.name+' '+field});
        });
        return;
      }
      if(!Annotations.isDisplayField({top:name,field,type,siblings})||Annotations.looksTechnical(text))return;
      // A bare "name" or "label" in a plugin about fonts, pictures, sounds...
      // names that resource (FontLoad "name" is a font family).
      if(Annotations.words(field).length===1&&['name','label'].includes(Annotations.words(field)[0])&&
         !Annotations.isDisplayName(plugin.name+'Name'))return;
      // The post-apply re-read looks for our own output: a translation equal to
      // a key used elsewhere ("Sim.") must still be found.
      if(!verify&&gameKeys&&gameKeys.has(text.trim()))return;
      const id='plugins.js:'+JSON.stringify(keys);
      if(seen.has(id))return;
      seen.add(id);
      rows.push({id,file:'js/plugins.js',keys,original:text,clean:text,nativeKind:'pluginParameter',escapeParts:[],
        category:'plugin.parameter',context:'Plugin text: '+plugin.name+' '+field});
    });
  }
}
function extract(root,options={}){const index=load(root);if(!index)return[];const rows=[];const seen=new Set();index.plugins.forEach((plugin,i)=>{if(!plugin.status)return;for(const schema of SCHEMAS[plugin.name]||[]){function walk(value,keys,remaining){if(!remaining.length){if(typeof value==='string'&&value.trim()&&!seen.has('plugins.js:'+JSON.stringify(keys))&&seen.add('plugins.js:'+JSON.stringify(keys)))rows.push({id:'plugins.js:'+JSON.stringify(keys),file:'js/plugins.js',keys,original:value,clean:value,nativeKind:'pluginParameter',escapeParts:[],context:'Visible command label: '+plugin.name});return;}const [key,...rest]=remaining;if(key==='$json'){if(typeof value!=='string')return;walk(JSON.parse(value),keys.concat(key),rest);}else if(key==='*'){if(Array.isArray(value))value.forEach((item,j)=>walk(item,keys.concat(j),rest));}else if(value&&Object.hasOwn(value,key))walk(value[key],keys.concat(key),rest);}walk(plugin.parameters,[i,'parameters'],schema);}if(typeof plugin.name==='string')annotated(root,index,plugin,i,rows,seen,options.gameKeys,options.verify===true);});return rows;}
function prepare(root,texts,translations){const selected=texts.filter(t=>t.nativeKind==='pluginParameter'&&translations.has(t.id));if(!selected.length)return null;const index=load(root);if(!index)throw Error('Plugin index disappeared');for(const text of selected){if(read(index.plugins,text.keys)!==text.original)throw Error('Plugin parameter source changed');update(index.plugins,text.keys,translations.get(text.id));}return{...index,count:selected.length,output:index.source.slice(0,index.start)+JSON.stringify(index.plugins,null,2)+index.source.slice(index.end+1)};}
function commit(prepared){if(!prepared)return{count:0,modifiedFiles:[]};replaceFile(prepared.file,prepared.output);return{count:prepared.count,modifiedFiles:[prepared.file]};}
function choiceHelpCommands(root) {
  const plugin = load(root)?.plugins.find(item => item.name === 'MPP_ChoiceEX' && item.status);
  if (!plugin) return new Set();
  try {
    const commands = JSON.parse(plugin.parameters?.['Choice Help Commands'] || '[]');
    return new Set(Array.isArray(commands) ? commands.filter(value => typeof value === 'string') : []);
  } catch {
    return new Set();
  }
}
function inventory(root, commands) {
  const index = load(root);
  const plugins = (index?.plugins || []).filter(plugin => plugin.status && typeof plugin.name === 'string');
  const active = new Set(plugins.map(plugin => plugin.name));
  return {
    active: plugins.map(plugin => {
      const parts = plugin.name.split('/');
      const safeName = parts.every(part => part && part !== '.' && part !== '..' && !/[\\:]/.test(part));
      const script = safeName ? path.join(path.dirname(index.file),'plugins',...parts) + '.js' : null;
      const info = script && fs.lstatSync(script, {throwIfNoEntry:false});
      const scriptPresent = Boolean(info?.isFile());
      const source = scriptPresent && info.size <= 2_000_000 ? fs.readFileSync(script,'utf8') : null;
      const displaySignals = source === null ? [] : [
        [/\b(?:drawText(?:Ex)?|addCommand|setHelpText)\s*\(/, 'UI_TEXT_CALLS'],
        [/\b(?:loadPicture|drawPicture|drawScreenPicture)\s*\(/, 'PICTURE_UI'],
        [/\.csv\b|\bparseFromCSV\b/i, 'CSV_REFERENCES']
      ].filter(([pattern]) => pattern.test(source)).map(([,signal]) => signal);
      const eventCommands = commands.filter(row => row.plugin === plugin.name);
      const externalCsv = plugin.name === 'ExternMessage' ? plugin.parameters?.['Csv File Path'] : undefined;
      return {name:plugin.name, scriptPresent, sourceInspected:source !== null, displaySignals,
        parameterSchema:Object.hasOwn(SCHEMAS,plugin.name),
        eventCommands, ...(externalCsv ? {externalCsv, externalCsvStatus:'REVIEW_REQUIRED'} : {})};
    }),
    eventCommandsWithoutActivePlugin: commands.filter(row => !active.has(row.plugin))
  };
}
module.exports={extract,prepare,commit,choiceHelpCommands,inventory,load,read,update};

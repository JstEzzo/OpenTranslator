"use strict";
const fs=require('fs'),path=require('path');
// Explicit plugin schemas prevent asset paths, script expressions and IDs from being translated.
const SCHEMAS={AnotherNewGame:[['anotherDataList','$json','*','$json','name']]};
function load(root){const directory=fs.existsSync(path.join(root,'www','js','plugins.js'))?path.join(root,'www'):root;const file=path.join(directory,'js','plugins.js');if(!fs.existsSync(file))return null;const source=fs.readFileSync(file,'utf8'),start=source.indexOf('['),end=source.lastIndexOf(']');if(start<0||end<start)throw Error('Unsupported plugin index');const plugins=JSON.parse(source.slice(start,end+1));if(!Array.isArray(plugins))throw Error('Unsupported plugin index');return{file,source,start,end,plugins};}
function read(value,keys){for(const key of keys)value=key==='$json'?JSON.parse(value):value[key];return value;}
function update(value,keys,replacement){if(!keys.length)return replacement;const [key,...rest]=keys;if(key==='$json')return JSON.stringify(update(JSON.parse(value),rest,replacement));value[key]=update(value[key],rest,replacement);return value;}
function extract(root){const index=load(root);if(!index)return[];const rows=[];index.plugins.forEach((plugin,i)=>{if(!plugin.status)return;for(const schema of SCHEMAS[plugin.name]||[]){function walk(value,keys,remaining){if(!remaining.length){if(typeof value==='string'&&value.trim())rows.push({id:'plugins.js:'+JSON.stringify(keys),file:'js/plugins.js',keys,original:value,clean:value,nativeKind:'pluginParameter',escapeParts:[],context:'Visible command label: '+plugin.name});return;}const [key,...rest]=remaining;if(key==='$json'){if(typeof value!=='string')return;walk(JSON.parse(value),keys.concat(key),rest);}else if(key==='*'){if(Array.isArray(value))value.forEach((item,j)=>walk(item,keys.concat(j),rest));}else if(value&&Object.hasOwn(value,key))walk(value[key],keys.concat(key),rest);}walk(plugin.parameters,[i,'parameters'],schema);}});return rows;}
function prepare(root,texts,translations){const selected=texts.filter(t=>t.nativeKind==='pluginParameter'&&translations.has(t.id));if(!selected.length)return null;const index=load(root);if(!index)throw Error('Plugin index disappeared');for(const text of selected){if(read(index.plugins,text.keys)!==text.original)throw Error('Plugin parameter source changed');update(index.plugins,text.keys,translations.get(text.id));}return{...index,count:selected.length,output:index.source.slice(0,index.start)+JSON.stringify(index.plugins,null,2)+index.source.slice(index.end+1)};}
function commit(prepared){if(!prepared)return{count:0,modifiedFiles:[]};const temporary=prepared.file+'.opent-'+process.pid+'.tmp';fs.writeFileSync(temporary,prepared.output);fs.renameSync(temporary,prepared.file);return{count:prepared.count,modifiedFiles:[prepared.file]};}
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
module.exports={extract,prepare,commit,choiceHelpCommands,inventory};

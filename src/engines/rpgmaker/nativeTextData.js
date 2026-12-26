"use strict";
const { replaceFile } = require('../../utils/replaceFile');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { choiceHelpCommands, inventory, load: loadPluginIndex, read: readEncoded, update: updateEncoded } = require('./pluginTextData');
const Annotations = require('./pluginAnnotations');
const GameKeys = require('./gameKeys');
const { isSourceKey } = require('./translationRegistry');
const { decode: decodeLiteral, encode: encodeLiteral } = require('./pluginScriptText');
// Audit 2026-12-13: "Control Variables" (code 122) with a script operand that
// is one plain string literal stores text in a variable; menus and messages
// show it (\V[n], quest panels). Only that exact shape is text: any other
// script is code. Literals the game compares elsewhere stay (game keys).
function variableScriptText(script) {
  const match = /^\s*(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1\s*;?\s*$/.exec(String(script));
  if (!match || (match[1] === '`' && match[2].includes('${'))) return null;
  return { quote: match[1], value: decodeLiteral(match[2]) };
}
// Audit 2026-12-26: a whole sentence in a plugin's own data file is shown text
// whatever its field is called ("lines", "summary", "body"): an id, a file name
// or a command is never written with a capital, several words and a full stop.
function isProse(value) {
  const text = String(value).trim();
  return /^["'\u201c\u2018(*]*(?:\\[A-Za-z]+\[[^\]]*\])*\p{Lu}/u.test(text) && /[.!?\u2026]["'\u201d\u2019)*]*$/.test(text) &&
    (text.match(/(?<![\p{L}\d])\p{L}[\p{L}'\u2019-]*(?![\p{L}\d(=])/gu) || []).length >= 3 && /\s\p{Ll}{2,}/u.test(text) &&
    !/[;=<>`]|\$\{|\/\//.test(text.replace(/\\[A-Za-z]+<[^>]*>/g, ''));
}
const KEY_TYPE_LISTS = ['elements','skillTypes','weaponTypes','armorTypes','equipTypes'];
const SOURCE_SCRIPT = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff66-\uff9f\uac00-\ud7af]/;
const STANDARD_FILES = new Set(['Actors','Animations','Armors','Classes','CommonEvents','Enemies','Items','MapInfos','Skills','States',
  'System','Tilesets','Troops','Weapons']);
// Keys that name files, assets or other records: their values are never shown text.
const REFERENCE_KEYS = new Set(['bgm','bgs','me','se','sound','voice','audio','image','images','img','picture','pictures','pict','pic',
  'face','character','file','files','folder','path','model','models','font','id','ids','key','keys','symbol','tag','tags','animation',
  'motion','script','code','eval','switch','variable','prompt','prompts','url','src','start','ref','target','jump','goto','link','chip']);
// Audit 2026-12-13: MV plugin commands (code 356) are one line split at
// spaces. Only commands handled by a plugin that shows them as choices or
// message text are read, and only their "label" pieces ("label=1|label=2").
function displayCommandNames(root, plugins) {
  const names = new Set();
  for (const plugin of plugins) {
    const parts = String(plugin.name).split('/');
    if (!parts.every(part => part && part !== '.' && part !== '..' && !/[\\:]/.test(part))) continue;
    for (const base of [path.join(root,'www','js','plugins'),path.join(root,'js','plugins')]) {
      const file = path.join(base,...parts)+'.js';
      if (!fs.lstatSync(file,{throwIfNoEntry:false})?.isFile() || fs.statSync(file).size > 5_000_000) continue;
      const source = fs.readFileSync(file,'utf8');
      if (!/\$gameMessage\.(?:setChoices|add)\s*\(/.test(source) || /\b(?:ImageManager|AudioManager)\b|loadBitmap/.test(source)) break;
      for (const match of source.matchAll(/\bcommand\s*[!=]==?\s*(["'])([\w.-]+)\1|\bcase\s+(["'])([\w.-]+)\3\s*:/g)) names.add(match[2] || match[4]);
      break;
    }
  }
  return names;
}
function commandPieces(line) {
  // [argIndex, pieceIndex, label] for each "label" or "label=value" piece of the arguments.
  const out = [];
  String(line).split(' ').forEach((arg, argIndex) => {
    if (!argIndex) return;
    arg.split('|').forEach((piece, pieceIndex) => {
      const at = piece.lastIndexOf('=');
      const label = at >= 0 && /^-?[\w.]+$/.test(piece.slice(at + 1)) ? piece.slice(0, at) : piece;
      out.push([argIndex, pieceIndex, label]);
    });
  });
  return out;
}
function setCommandPiece(line, argIndex, pieceIndex, expected, value) {
  const args = String(line).split(' '), pieces = args[argIndex]?.split('|');
  const piece = pieces?.[pieceIndex];
  if (piece === undefined) return null;
  const at = piece.lastIndexOf('=');
  const hasValue = at >= 0 && /^-?[\w.]+$/.test(piece.slice(at + 1));
  if ((hasValue ? piece.slice(0, at) : piece) !== expected) return null;
  const safe = String(value).replace(/\s+/g, '\u00a0').replace(/\|/g, '\uff5c').replace(/=/g, '\uff1d');
  pieces[pieceIndex] = safe + (hasValue ? piece.slice(at) : '');
  args[argIndex] = pieces.join('|');
  return args.join(' ');
}
function assetNames(root) {
  const names = new Set();
  for (const base of [path.join(root,'www'),root]) for (const top of ['img','audio','movies']) {
    const stack = [path.join(base,top)];
    while (stack.length) {
      const dir = stack.pop();
      let entries; try { entries = fs.readdirSync(dir,{withFileTypes:true}); } catch { continue; }
      for (const entry of entries) {
        if (entry.isDirectory()) stack.push(path.join(dir,entry.name));
        else names.add(entry.name.replace(/\.[^.]+$/,'').replace(/\.[^.]+$/,''));
      }
    }
  }
  return names;
}
function dataDirectory(root) {
  for (const dir of [path.join(root,'www','data'),path.join(root,'data')]) {
    if (fs.existsSync(path.join(dir,'System.json'))) return dir;
  }
  return null;
}
const normalize = value => String(value).replace(/\s+/gu,' ').trim();
function get(object, keys) { for (const key of keys) object = object[key]; return object; }
function extract(root, options = {}) {
  const dir = options.dataDir || dataDirectory(root);
  if (!dir) return null;
  const helpCommands = choiceHelpCommands(root);
  const pluginCommands = new Map();
  const texts = []; let preservedNames = 0;
  const files = fs.readdirSync(dir).filter(name=>name.endsWith('.json')).sort().map(file => ({file, stem:path.basename(file,'.json'),
    data:JSON.parse(fs.readFileSync(path.join(dir,file),'utf8').replace(/^\uFEFF/,''))}));
  let activePlugins = [];
  try { activePlugins = (loadPluginIndex(root)?.plugins || []).filter(plugin => plugin && plugin.status && typeof plugin.name === 'string'); }
  catch { activePlugins = []; }
  // Text the game's logic looks up by its exact value stays as it is.
  const gameKeys = GameKeys.collect(root, files, activePlugins);
  const isKey = value => typeof value === 'string' && gameKeys.has(value.trim());
  const displayCommands = displayCommandNames(root, activePlugins);
  let assets = null;
  const isAsset = value => (assets ||= assetNames(root)).has(String(value).trim());
  for (const {file, stem, data} of files) {
    function add(value, keys, kind, extra={}) {
      if (typeof value !== 'string' || !value.trim()) return;
      let category = kind === 'messageBlock' ? 'event.dialogue' : 'database.field';
      if (kind !== 'messageBlock') {
        if (stem === 'System') category = keys[0] === 'terms' ? 'system.' + keys[1] : 'system.' + keys[0];
        else if (keys.includes('parameters')) category = 'event.field';
        else if (keys.at(-1) === 'displayName') category = 'map.name';
        else if (keys.length === 2) category = stem.toLowerCase() + '.' + keys[1];
      }
      texts.push({id:file+':'+kind+':'+JSON.stringify(keys),file,keys,original:value,clean:kind==='messageBlock'?normalize(value):value,
        nativeKind:kind,category,escapeParts:[],...extra});
    }
    function walk(node, keys) {
      if (Array.isArray(node) && node.some(item=>item && Number.isInteger(item.code) && Array.isArray(item.parameters))) {
        let choiceHelpIndent = null;
        let commentTag = null;
        for (let index=0;index<node.length;index++) {
          const command=node[index];
          if (!command || !Array.isArray(command.parameters)) {
            choiceHelpIndent = null;
            continue;
          }
          if (command.code === 108) {
            choiceHelpIndent = helpCommands.has(command.parameters[0]) ? command.indent : null;
            // Audit 2026-12-13: plugins read text from comment blocks such as
            // <Label> ... </Label> (name shown over an event) or
            // <Proximity Message> ... </Proximity Message>. The lines between
            // a tag whose name says "shown text" and its closing tag are text.
            const open = choiceHelpIndent === null && String(command.parameters[0] ?? '').match(/^\s*<([^<>:\/]+)>\s*$/);
            commentTag = open && Annotations.isDisplayName(open[1]) ? open[1].trim().toLowerCase() : null;
            continue;
          }
          if (command.code === 408 && commentTag !== null) {
            const line = String(command.parameters[0] ?? '');
            const close = line.match(/^\s*<\/([^<>]+)>\s*$/);
            if (close && close[1].trim().toLowerCase() === commentTag) commentTag = null;
            else if (!/^\s*</.test(line) && !Annotations.looksTechnical(line)) {
              add(line, keys.concat(index, 'parameters', 0), 'field', {category:'event.commentText', context:'Comment block text: <' + commentTag + '>'});
            }
            continue;
          }
          commentTag = null;
          if (command.code === 408 && choiceHelpIndent !== null && command.indent === choiceHelpIndent) {
            add(command.parameters[0], keys.concat(index,'parameters',0), 'field', {category:'event.choiceHelp'});
            continue;
          }
          choiceHelpIndent = null;
          if (command.code === 357 && typeof command.parameters[0] === 'string' &&
              typeof command.parameters[1] === 'string') {
            const [plugin, name] = command.parameters;
            const key = JSON.stringify([plugin,name]);
            const entry = pluginCommands.get(key) || {plugin,name,count:0,
              status:plugin === 'LL_GalgeChoiceWindow' && name === 'showChoice' ? 'DISPLAY_FIELDS_SUPPORTED' : 'REVIEW_REQUIRED'};
            entry.count++;
            pluginCommands.set(key,entry);
          }
          if (command.code === 356 && typeof command.parameters[0] === 'string' && displayCommands.has(command.parameters[0].split(' ')[0])) {
            for (const [argIndex, pieceIndex, label] of commandPieces(command.parameters[0])) {
              if (!/\p{L}/u.test(label) || (!options.verify && !/[^\x00-\x7f]/.test(label)) || Annotations.looksTechnical(label) || isKey(label)) continue;
              add(label, keys.concat(index,'parameters',0,'$piece',argIndex,pieceIndex), 'commandPiece',
                {category:'event.pluginText', context:'Plugin command text: ' + command.parameters[0].split(' ')[0],
                  clean:label.replace(/\u00a0/g,' ')});
            }
            continue;
          }
          if (command.code===401 && typeof command.parameters[0]==='string') {
            const start=index, lines=[];
            while(index<node.length && node[index]?.code===401 && typeof node[index].parameters?.[0]==='string') {
              lines.push(node[index].parameters[0]); index++;
            }
            index--;
            add(lines.join('\n'),keys.concat(start),'messageBlock',{listKeys:keys,blockStart:start,sourceLines:lines});
          } else if (command.code===102 && Array.isArray(command.parameters[0])) {
            command.parameters[0].forEach((value,i)=>add(value,keys.concat(index,'parameters',0,i),'field'));
          } else if ([320,324,325].includes(command.code)) add(command.parameters[1],keys.concat(index,'parameters',1),'field');
          else if(command.code===101) add(command.parameters[4],keys.concat(index,'parameters',4),'field');
          else if(command.code===405) add(command.parameters[0],keys.concat(index,'parameters',0),'field');
          else if (command.code === 122 && command.parameters[3] === 4) {
            const literal = variableScriptText(command.parameters[4]);
            // Verify re-reads applied text: a translation that happens to match a
            // game key is still the applied text, so the key rule is skipped there.
            const target = [command.parameters[0], command.parameters[1]];
            const readByCode = !options.verify && Array.from({length: Math.max(0, target[1] - target[0] + 1)}, (_, i) => target[0] + i)
              .some(id => gameKeys.readVariables?.has(id));
            if (literal && /\p{L}/u.test(literal.value) && !readByCode && (options.verify || !isKey(literal.value)))
              add(literal.value, keys.concat(index, 'parameters', 4), 'variableScript', {category:'event.variableText', quote:literal.quote});
          }
          else if (command.code === 357 && command.parameters[0] === 'LL_GalgeChoiceWindow' &&
                   command.parameters[1] === 'showChoice') {
            const args = command.parameters[3];
            if (!args || typeof args !== 'object') continue;
            const base = keys.concat(index, 'parameters', 3);
            add(args.messageText, base.concat('messageText'), 'field', {category:'event.pluginChoicePrompt'});
            if (typeof args.choices !== 'string') continue;
            try {
              const choices = JSON.parse(args.choices);
              if (Array.isArray(choices)) choices.forEach((choice, choiceIndex) => {
                const entry = JSON.parse(choice);
                add(entry?.label, base.concat('choices', choiceIndex, 'label'), 'galgeChoiceLabel',
                  {category:'event.pluginChoiceLabel'});
              });
            } catch (error) {
              if (!(error instanceof SyntaxError)) throw error;
            }
          } else if (command.code === 357 && command.parameters[3] && typeof command.parameters[3] === 'object' &&
                     !Array.isArray(command.parameters[3])) {
            // Audit 2026-12-10: text arguments of any plugin command (popups,
            // pictures with text) were never extracted. The plugin's own @arg
            // declarations and the argument name decide what is shown text.
            const declared = Annotations.load(root, command.parameters[0])?.commands.get(command.parameters[1]);
            const structs = Annotations.load(root, command.parameters[0])?.structs || new Map();
            const argNames = Object.keys(command.parameters[3]);
            for (const [name, value] of Object.entries(command.parameters[3])) {
              Annotations.walkValue(value, declared?.get(name), name, keys.concat(index, 'parameters', 3, name), structs,
                (text, textKeys, field, type, siblings) => {
                  if (!Annotations.isDisplayField({ top: name, field, type, command: true, siblings: field === name ? argNames : siblings }) ||
                      (!options.verify && (Annotations.looksTechnical(text) || Annotations.isSettingValue(text) || isKey(text)))) return;
                  add(text, textKeys, 'field', {category:'event.pluginText',
                    context:'Plugin command text: ' + command.parameters[0] + ' ' + command.parameters[1] + ' ' + field});
                });
            }
          }
        }
        return;
      }
      if (node && typeof node==='object') { for(const [key,value] of Object.entries(node)) walk(value,keys.concat(Array.isArray(node)?Number(key):key)); return; }
      if (typeof node!=='string' || !node.trim()) return;
      let allowed=false;
      let nameLike=false;
      if(stem==='System') {
        // Variable and switch names are shown by the cheat panel and the debug
        // screen; the engine never looks them up. A name the game uses as text stays.
        allowed=['terms','currencyUnit','gameTitle','variables','switches',...KEY_TYPE_LISTS].includes(keys[0]);
        nameLike=['variables','switches',...KEY_TYPE_LISTS].includes(keys[0]);
      }
      else if(/^Map\d+$/i.test(stem)) allowed=keys.length===1 && keys[0]==='displayName';
      // Audit 2026-12-13: map names are shown by plugins and the cheat panel's
      // teleport list; a name the game looks up stays.
      else if(stem==='MapInfos') {
        allowed=keys.length===2 && keys[1]==='name' && !/<[^<>]+>|[{};$\\]/.test(node);
        nameLike=true;
      }
      // Audit 2026-12-13: plugins load their own data files (galleries,
      // status layouts, menus). A field whose name says it is shown text, under
      // no key that points at an asset or record, is text.
      else if(!STANDARD_FILES.has(stem)) {
        const last=keys.findLast(key=>typeof key==='string');
        const prose=isProse(node);
        // A value in the game's script under a key that names nothing (a, b, a
        // list of phrases) is shown text too, unless the game looks it up.
        allowed=Boolean(last) && (Annotations.isDisplayName(last) || /^(?:category|genre|group)$/i.test(last) ||
          SOURCE_SCRIPT.test(node) || prose || (options.verify && /\p{L}/u.test(node))) &&
          !isSourceKey(get(data,keys.slice(0,-1)),keys.at(-1)) &&
          !(prose || options.verify ? [last] : keys).some(key=>typeof key==='string' && Annotations.words(key).some(word=>REFERENCE_KEYS.has(word))) &&
          (options.verify || (!Annotations.looksTechnical(node) && !isAsset(node)));
        nameLike=true;
      }
      else if(['Actors','Classes','Skills','Items','Weapons','Armors','Enemies','States'].includes(stem)) {
        allowed=keys.length===2 && ['name','nickname','description','profile','message1','message2','message3','message4'].includes(keys[1]);
        nameLike=['name','nickname'].includes(keys[1]);
      }
      // Audit 2026-12-10: actor names were always kept in the source language,
      // so "\N[1]" showed a Japanese name inside translated dialogue. Names
      // are translated now unless the game's logic looks them up by text.
      // Audit 2026-12-13: an item, weapon, armor or skill name the game looks up
      // keeps its text in "name"; its translation goes to "otDisplayName",
      // which OpenTranslatorTextWrap draws in menus and shops.
      // Audit 2026-12-14: on verify, a translated name that happens to match a
      // game key was looked for in "otDisplayName", which only exists when the
      // ORIGINAL was a key; the name itself is re-read then.
      if(allowed && nameLike && isKey(node) && DISPLAY_NAME_FILES.has(stem) && keys.length===2 && keys[1]==='name' &&
         (!options.verify || typeof data[keys[0]]?.otDisplayName==='string')) {
        const holder=data[keys[0]];
        if(options.verify) { if(typeof holder?.otDisplayName==='string') add(holder.otDisplayName,keys,'displayName'); }
        else add(node,keys,'displayName');
        preservedNames++;return;
      }
      // Audit 2026-12-14: on verify these rules looked at the TRANSLATED text, so a
      // translation that matched a game key or began with "*" was not re-read and
      // counted as missing. Verify only checks presence; it skips no name.
      if(allowed && nameLike && isKey(node) && !options.verify) {preservedNames++;return;}
      // Plugins read tags and code inside variable/switch names (<Self>, <Map>, <JS> ...): those names stay.
      // Audit 2026-12-13: so do names starting with a symbol (SelfVariable reads
      // "$", "%" and "#" prefixes); the translator dropped "%" and the variable
      // stopped being an event's own one (ARPG "EventId(0) is invalid").
      if(allowed && !options.verify && stem==='System' && ['variables','switches'].includes(keys[0]) && /<[^<>]+>|[{};$\\]|^\s*[%#!*@&^~=+|?]/.test(node)) {preservedNames++;return;}
      if(allowed) add(node,keys,'field');
    }
    walk(data,[]);
  }
  return {texts,count:texts.length,preservedNames,gameKeys,dataDir:dir,pluginInventory:inventory(root,[...pluginCommands.values()]),coverageScope:'Structured database text and complete message blocks; plugin scripts, dynamic text and images require separate verification'};
}
function divide(text,count) {
  const result=[]; let remaining=String(text);
  for(let i=0;i<count-1;i++) {
    const desired=Math.ceil(remaining.length/(count-i));
    const boundaries=[...remaining.matchAll(/\s+/gu)].map(match=>match.index).filter(index=>index>0);
    if(!boundaries.length) {result.push(remaining);remaining='';continue;}
      const score = boundary => {
        const left = remaining.slice(0, boundary);
        const right = remaining.slice(boundary);
        const awkward = /\bpor$/iu.test(left) && /^\s+favor\b/iu.test(right);
        return Math.abs(boundary - desired) + (awkward ? 8 : 0);
      };
      const nearest=boundaries.reduce((best,current)=>score(current)<score(best)?current:best,boundaries[0]);
    result.push(remaining.slice(0,nearest).trim());remaining=remaining.slice(nearest).trim();
  }
  result.push(remaining);return result;
}
const DISPLAY_NAME_FILES=new Set(['Items','Weapons','Armors','Skills']);
function apply(root,texts,translations) {
  const dir=dataDirectory(root); if(!dir) throw new Error('RPG Maker data directory not found');
  const files=new Map();let count=0;
  for(const text of texts) {
    const translated=translations.get(text.id);
    if(typeof translated!=='string' || !translated.trim() || translated===text.clean ||
       (text.appliedTranslation && normalize(translated)===normalize(text.appliedTranslation))) continue;
    if(path.basename(text.file)!==text.file) throw new Error('Unexpected native database path');
    if(!files.has(text.file)) files.set(text.file,JSON.parse(fs.readFileSync(path.join(dir,text.file),'utf8').replace(/^\uFEFF/,'')));
    const data=files.get(text.file);
    if(text.nativeKind==='messageBlock') {
      const list=get(data,text.listKeys);
      const expectedLines = text.currentSourceLines || text.sourceLines;
      for(let i=0;i<expectedLines.length;i++) {
        if(list[text.blockStart+i]?.code!==401 || list[text.blockStart+i].parameters[0]!==expectedLines[i]) throw new Error('Message source changed before application');
      }
      // Audit 2026-12-10: the block was sent as one line; a line break in the
      // answer ended up inside one 401 line (an extra line in the message box).
      const lines=divide(normalize(translated),text.sourceLines.length);
      lines.forEach((line,i)=>{list[text.blockStart+i].parameters[0]=line;});
    } else if (text.nativeKind === 'commandPiece') {
      const at=text.keys.indexOf('$piece');
      const holder=get(data,text.keys.slice(0,at-1)),key=text.keys[at-1];
      const line=setCommandPiece(holder[key],text.keys[at+1],text.keys[at+2],text.currentOriginal ?? text.original,translated);
      if(line===null) throw new Error('Plugin command source changed before application');
      holder[key]=line;
    } else if (text.nativeKind === 'variableScript') {
      const parent=get(data,text.keys.slice(0,-1)),key=text.keys.at(-1);
      const literal=variableScriptText(parent[key]);
      if(!literal || literal.value!==(text.currentOriginal ?? text.original)) throw new Error('Variable script source changed before application');
      parent[key]=literal.quote+encodeLiteral(translated,literal.quote)+literal.quote;
    } else if (text.nativeKind === 'galgeChoiceLabel') {
      const args = get(data, text.keys.slice(0, -3));
      const choiceIndex = text.keys.at(-2);
      const choices = JSON.parse(args.choices);
      const choice = JSON.parse(choices[choiceIndex]);
      if (choice.label !== (text.currentOriginal ?? text.original)) throw new Error('Choice label source changed before application');
      choice.label = translated;
      choices[choiceIndex] = JSON.stringify(choice);
      args.choices = JSON.stringify(choices);
    } else if (text.nativeKind === 'displayName') {
      const holder=get(data,text.keys.slice(0,-1));
      if(holder?.name!==(text.currentOriginal ?? text.original)) throw new Error('Database source changed before application');
      holder.otDisplayName=translated;
    } else if (text.keys.includes('$json')) {
      // Text stored inside a JSON-encoded plugin argument (VisuStella ":json",
      // lists and structs): decode, replace, encode again.
      const at=text.keys.indexOf('$json');
      const holder=get(data,text.keys.slice(0,at-1)),key=text.keys[at-1],inner=text.keys.slice(at);
      if(readEncoded(holder[key],inner)!==(text.currentOriginal ?? text.original)) throw new Error('Plugin argument source changed before application');
      holder[key]=updateEncoded(holder[key],inner,translated);
    } else {
      const parent=get(data,text.keys.slice(0,-1)),key=text.keys[text.keys.length-1];
      if(parent[key]!== (text.currentOriginal ?? text.original)) throw new Error('Database source changed before application');
      parent[key]=translated;
    }
    count++;
  }
  const modifiedFiles=[],fileHashes={};
  for(const [file,data] of files) {
    const target=path.join(dir,file);
    const bytes=Buffer.from(JSON.stringify(data));
    replaceFile(target,bytes);
    modifiedFiles.push(target);fileHashes[path.relative(root,target)]=crypto.createHash('sha256').update(bytes).digest('hex');
  }
  return {count,modifiedFiles,fileHashes};
}
module.exports={extract,apply,dataDirectory,normalize,divide,commandPieces,setCommandPiece};

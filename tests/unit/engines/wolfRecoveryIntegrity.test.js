'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'opent-wolf-recovery-'));
const Wolf=require('../../../src/engines/wolf/wolfAdapter');
global.log=()=>{};
(async()=>{
 const adapter=new Wolf(),file=path.join(root,'dialogue.txt');
 fs.writeFileSync(file,'Original dialogue');
 const first=adapter.backupManager.createSessionBackup(root,[file],{sessionId:'first'});assert(first.success);
 fs.writeFileSync(file,'First translation');
 const second=adapter.backupManager.createSessionBackup(root,[file],{sessionId:'second'});assert(second.success);
 fs.writeFileSync(file,'Current translation');
 const wrong=await adapter.rollback(root,{sessionId:'missing'});
 assert.equal(wrong.success,false);
 assert.equal(fs.readFileSync(file,'utf8'),'Current translation');
 assert(fs.existsSync(path.join(first.sessionBackupDir,'metadata.json')),'Failed recovery must preserve the original backup');
 assert(fs.existsSync(path.join(second.sessionBackupDir,'metadata.json')),'Failed recovery must preserve all other sessions');
 const exact=await adapter.rollback(root,{sessionId:'first'});assert(exact.success);
 assert.equal(fs.readFileSync(file,'utf8'),'Original dialogue');
 assert(!fs.existsSync(path.join(first.sessionBackupDir,'metadata.json')),'Canonical recovery consumes only the selected successful session');
 assert(fs.existsSync(path.join(second.sessionBackupDir,'metadata.json')));
 fs.writeFileSync(file,'Newer contents');
 fs.writeFileSync(path.join(second.sessionBackupDir,'original','dialogue.txt'),'Damaged backup');
 const corrupt=await adapter.rollback(root,{sessionId:'second'});
 assert.equal(corrupt.success,false);
 assert.equal(fs.readFileSync(file,'utf8'),'Newer contents','Corrupt backup must not restore another session');
 assert(fs.existsSync(path.join(second.sessionBackupDir,'metadata.json')),'Corrupt backup must remain available for inspection');
 // Loose texts: only the translated line changes, in the encoding the file already had.
 const sjis=hex=>Buffer.from(hex,'hex'),game=path.join(root,'game');fs.mkdirSync(game);
 const japanese=sjis('82b182f182c982bf82cd'),notes=path.join(game,'notes.txt'),plain=path.join(game,'plain.txt'),odd=path.join(game,'odd.txt');
 const before=Buffer.concat([japanese,Buffer.from('\r\nOpen the door\r\n'),japanese,Buffer.from('\r\n')]);
 fs.writeFileSync(notes,before);fs.writeFileSync(plain,'\ufeffFirst line\r\nSecond line\r\n');fs.writeFileSync(odd,Buffer.from([0x41,0x42,0x43,0x81,0x0a,0xff,0xfe]));
 fs.writeFileSync(path.join(game,'table.csv'),'Some words,More words\n');fs.writeFileSync(path.join(game,'setup.json'),'{"a":"Some words"}');
 fs.writeFileSync(path.join(game,'LOUD.TXT'),'Upper case name\n');
 const oddBytes=fs.readFileSync(odd),read=await adapter.extract(game);assert(read.success,read.error);
 assert(read.texts.some(t=>t.original==='\u3053\u3093\u306b\u3061\u306f'),'Japanese must be read as written');
 assert(!read.texts.some(t=>t.file==='odd.txt'),'A file of unknown encoding is left alone');
 const id=o=>read.texts.find(t=>t.original===o).id,wanted=new Map([[id('Open the door'),'Abra o port\u00e3o'],[id('Second line'),'Segunda \u00e7'],[id('Upper case name'),'Nome']]);
 assert(!read.texts.some(t=>/csv|json/.test(t.file)),'Formats that cannot be written are not offered');
 const done=await adapter.apply(game,read.texts,wanted,{sessionId:'loose'});assert(done.success,done.error);
 assert.deepStrictEqual(fs.readFileSync(notes),Buffer.concat([japanese,Buffer.from('\r\nAbra o portao\r\n'),japanese,Buffer.from('\r\n')]));
 assert.equal(fs.readFileSync(plain,'utf8'),'\ufeffFirst line\r\nSegunda \u00e7\r\n');
 assert.deepStrictEqual(fs.readFileSync(odd),oddBytes);assert.equal(fs.readFileSync(path.join(game,'LOUD.TXT'),'utf8'),'Nome\n');
 assert.equal(done.writtenTranslations.get(id('Open the door')),'Abra o portao','The check compares with what was written');
 assert((await adapter.rollback(game,{sessionId:'loose'})).success);assert.deepStrictEqual(fs.readFileSync(notes),before);
 // A line that changed since it was read is not overwritten.
 fs.writeFileSync(plain,'\ufeffFirst line\r\nEdited by a person\r\n');
 const stale=await adapter.apply(game,read.texts,new Map([[id('Second line'),'Segunda']]),{sessionId:'stale'});
 assert.equal(stale.success,false);assert.equal(fs.readFileSync(plain,'utf8'),'\ufeffFirst line\r\nEdited by a person\r\n');
 // The same for a text inside a data file.
 const data=path.join(game,'Data','BasicData'),dat=path.join(data,'Common.dat');fs.mkdirSync(data,{recursive:true});
 const chunk=text=>{const b=Buffer.from(text+'\0'),n=Buffer.alloc(4);n.writeUInt32LE(b.length);return Buffer.concat([n,b]);};
 fs.writeFileSync(dat,chunk('Hello there'));const again=await adapter.extract(game),hello=again.texts.find(t=>t.original==='Hello there');
 fs.writeFileSync(dat,chunk('Other words'));const changed=fs.readFileSync(dat);
 assert.equal((await adapter.apply(game,again.texts,new Map([[hello.id,'Oi']]),{sessionId:'dat'})).success,false);
 assert.deepStrictEqual(fs.readFileSync(dat),changed);
 // Data files: every shape of text is written, and without accents where Shift-JIS has none.
 const raw=(bytes,end='\0')=>{const b=Buffer.concat([bytes,Buffer.from(end)]),n=Buffer.alloc(4);n.writeUInt32LE(b.length);return Buffer.concat([n,b]);};
 const shapes=text=>Buffer.concat([raw(text||japanese),raw(Buffer.from(' Two lines\r\nhere \n')),raw(Buffer.from('No ending'),''),raw(Buffer.from('Plain'))]);
 fs.writeFileSync(dat,shapes());const all=(await adapter.extract(game)).texts.filter(t=>t.file.endsWith('.dat'));assert.equal(all.length,4);
 const said=['Ol\u00e1',' Duas linhas\r\naqui \n','Sem fim','\u00a1A\u00e7\u00e3o!'],ok=await adapter.apply(game,all,new Map(all.map((t,i)=>[t.id,said[i]])),{sessionId:'shapes'});
 assert(ok.success,ok.error);
 assert.deepStrictEqual(fs.readFileSync(dat),Buffer.concat([raw(Buffer.from('Ola')),raw(Buffer.from(said[1])),raw(Buffer.from('Sem fim'),''),raw(Buffer.from('Acao!'))]));
 assert.equal(ok.writtenTranslations.get(all[3].id),'Acao!');
 assert((await adapter.rollback(game,{sessionId:'shapes'})).success);assert.deepStrictEqual(fs.readFileSync(dat),shapes());
 console.log('pass=7 fail=0');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
 const resolved=path.resolve(root);if(resolved.startsWith(path.resolve(os.tmpdir())+path.sep))fs.rmSync(resolved,{recursive:true,force:true});
});

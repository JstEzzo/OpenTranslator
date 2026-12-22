'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),vm=require('vm');
const native=require('../../../src/engines/rpgmaker/nativeTextData'),wrap=require('../../../src/engines/rpgmaker/installTextWrap');
const QA=require('../../../src/core/quality/qaEngine');
assert.notEqual(QA.validate('\\{Hello','\\{Olá').qaStatus,'fail');
assert.equal(QA.validate('Hello','{Olá').qaStatus,'fail');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'opent-message-'));let pass=0;
try{
 fs.mkdirSync(path.join(root,'data'));fs.mkdirSync(path.join(root,'js'));
 fs.writeFileSync(path.join(root,'data/System.json'),JSON.stringify({gameTitle:'Title',terms:{yes:'Yes'},partyMembers:[1]}));
 const commands=[{code:101,indent:0,parameters:['',0,0,2,'Speaker']},{code:401,indent:0,parameters:['The citizens of Japan are aging and their birth rate is']},{code:401,indent:0,parameters:['declining. The population has fallen to two thirds.']},{code:355,indent:0,parameters:['console.log("Do not translate")']},{code:0,indent:0,parameters:[]}];
 const map={displayName:'Town',events:[null,{name:'TechnicalEvent',pages:[{list:commands}]}]};
 const target=path.join(root,'data/Map001.json');fs.writeFileSync(target,JSON.stringify(map));
 const extracted=native.extract(root),block=extracted.texts.find(x=>x.nativeKind==='messageBlock');
 assert(block.clean.includes('is declining.'));assert.equal(block.sourceLines.length,2);assert(!extracted.texts.some(x=>x.original.includes('console.log')||x.original==='TechnicalEvent'));pass++;
 const translation='Os cidadãos do Japão estão envelhecendo e sua taxa de natalidade está diminuindo. A população caiu para dois terços.';
 const result=native.apply(root,extracted.texts,new Map([[block.id,translation]]));assert.equal(result.count,1);
 const actual=JSON.parse(fs.readFileSync(target));const list=actual.events[1].pages[0].list;
 assert.deepStrictEqual(list.map(x=>[x.code,x.indent]),commands.map(x=>[x.code,x.indent]));assert.deepStrictEqual(list[3],commands[3]);assert.equal(native.normalize(list.slice(1,3).map(x=>x.parameters[0]).join(' ')),translation);pass++;
 const before=fs.readFileSync(target);assert.throws(()=>native.apply(root,[block],new Map([[block.id,'Outro texto']])));assert.deepStrictEqual(fs.readFileSync(target),before);pass++;
 fs.writeFileSync(target,JSON.stringify(map));
 native.apply(root,[block],new Map([[block.id,'A esta\u00e7\u00e3o est\u00e1 fechada, por favor espere aqui at\u00e9 de manh\u00e3.']]));
 const politeLines=JSON.parse(fs.readFileSync(target)).events[1].pages[0].list.slice(1,3);
 assert(politeLines.some(command=>command.parameters[0].includes('por favor')));pass++;
 fs.writeFileSync(path.join(root,'js/plugins.js'),'var $plugins = [{"name":"Existing","status":true,"parameters":{}}];');
 wrap.install(root);wrap.install(root);const index=fs.readFileSync(path.join(root,'js/plugins.js'),'utf8');assert.equal((index.match(/"name": "OpenTranslatorTextWrap"/g)||[]).length,1);assert(index.includes('Existing'));pass++;
 fs.writeFileSync(path.join(root,'js/plugins/OpenTranslatorTextWrap.js'),'foreign');assert.throws(()=>wrap.plan(root),/not owned/);pass++;
 const plugin=fs.readFileSync(path.resolve(__dirname, '../../../resources/templates/OpenTranslatorTextWrap.js'),'utf8');
 for(const buffered of [false,true]){
  function Window_Message(){this.contents={width:100};this.drawn=[];this.pause=false;}
  Window_Message.prototype.textWidth=t=>t.length*10;
  Window_Message.prototype.flushTextState=function(s){if(s.buffer){for(const c of s.buffer){this.drawn.push([c,s.x]);s.x+=10;}s.buffer='';}};
  Window_Message.prototype.processNewLine=function(s){this.flushTextState(s);s.x=s.startX;};
  Window_Message.prototype.processCharacter=function(s){const c=s.text[s.index++];if(c==='\n'){this.processNewLine(s);return;}if(buffered)s.buffer+=c;else{this.drawn.push([c,s.x]);s.x+=10;}};
  vm.runInNewContext(plugin,{Window_Message});
  const win=new Window_Message(),s={text:'Small words and verylongwordhere',index:0,x:20,startX:20,buffer:buffered?'':undefined};
  while(s.index<s.text.length)win.processCharacter(s);win.flushTextState(s);
  assert.equal(win.drawn.map(x=>x[0]).join(''),s.text);assert(win.drawn.filter(x=>x[0]!==' ').every(x=>x[1]+10<=100));pass++;
  const page=new Window_Message();page.processNewLine=function(s){this.flushTextState(s);s.x=s.startX;this.pause=true;};
  const state={text:'Word',index:0,x:90,startX:20,buffer:buffered?'':undefined};page.processCharacter(state);assert.equal(state.index,0);assert(page.pause);page.pause=false;page.processCharacter(state);assert.equal(state.index,1);pass++;
 }
 const help = [
  {code:108,indent:1,parameters:['ChoiceHelp']},
  {code:408,indent:1,parameters:['Shows a brief preview.']},
  {code:408,indent:1,parameters:['Second help line.']},
  {code:108,indent:1,parameters:['InternalNote']},
  {code:408,indent:1,parameters:['Keep this comment.']}
 ];
 fs.writeFileSync(target, JSON.stringify({events:[{pages:[{list:help}]}]}));
 fs.writeFileSync(path.join(root,'js/plugins.js'), 'var $plugins = '+JSON.stringify([
  {name:'MPP_ChoiceEX',status:true,parameters:{'Choice Help Commands':'["ChoiceHelp"]'}}
 ])+';');
 const tooltips = native.extract(root).texts.filter(row => row.category === 'event.choiceHelp');
 assert.deepEqual(tooltips.map(row => row.clean), ['Shows a brief preview.','Second help line.']);
 native.apply(root,tooltips,new Map([[tooltips[0].id,'Mostra uma prévia.']]));
 const patched=JSON.parse(fs.readFileSync(target)).events[0].pages[0].list;
 assert.equal(patched[1].parameters[0],'Mostra uma prévia.');
 assert.deepEqual(patched.slice(2),help.slice(2));
 pass++;
 const choices = [JSON.stringify({label:'Easy mode',resultNumber:'3',switchId:'2'}),
                  JSON.stringify({label:'Hard mode',resultNumber:'4',switchId:''})];
 const args = {messageText:'Select difficulty',choices:JSON.stringify(choices),variableNumber:'8',windowBgImage:'choice_panel'};
 const picker = {code:357,indent:0,parameters:['LL_GalgeChoiceWindow','showChoice','Choice',args]};
 const unrelated = {...picker,parameters:['OtherPlugin',...picker.parameters.slice(1)]};
 fs.writeFileSync(target,JSON.stringify({events:[{pages:[{list:[picker,unrelated]}]}]}));
 const audit=native.extract(root);
 const fields=audit.texts.filter(row=>row.category.startsWith('event.pluginChoice'));
 assert.equal(audit.pluginInventory.eventCommandsWithoutActivePlugin.find(row=>row.plugin==='OtherPlugin').status,'REVIEW_REQUIRED');
 assert.equal(audit.pluginInventory.active.find(row=>row.name==='MPP_ChoiceEX').sourceInspected,false);
 assert.deepEqual(fields.map(row=>row.clean),['Select difficulty','Easy mode','Hard mode']);
 const values=new Map(fields.map((row,i)=>[row.id,['Escolha a dificuldade','Modo fácil','Modo difícil'][i]]));
 assert.equal(native.apply(root,fields,values).count,3);
 const choiceEvent=JSON.parse(fs.readFileSync(target)).events[0].pages[0].list;
 assert.deepEqual(choiceEvent[1],unrelated);
 const savedArgs=choiceEvent[0].parameters[3];
 assert.equal(savedArgs.variableNumber,'8');
 assert.equal(savedArgs.windowBgImage,'choice_panel');
 assert.deepEqual(JSON.parse(savedArgs.choices).map(JSON.parse),[
  {label:'Modo fácil',resultNumber:'3',switchId:'2'},{label:'Modo difícil',resultNumber:'4',switchId:''}
 ]);
 assert.throws(()=>native.apply(root,fields,values),/source changed/);
 pass++;
 console.log(`pass=${pass} fail=0`);
}finally{fs.rmSync(root,{recursive:true,force:true});}

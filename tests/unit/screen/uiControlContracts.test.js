'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const source=require('../../screenSource').screenSource();
let passed=0;
function listener(id,indent,context){
 const marker=`$("${id}")?.addEventListener("click", async () => {`;
 const start=source.indexOf(marker);assert(start>=0,id);
 const end=source.indexOf('\n'+' '.repeat(indent)+'});',start);assert(end>start,id);
 const nodes=context.nodes;
 const sandbox={console,...context,$:key=>nodes[key]};
 nodes[id]??={};nodes[id].addEventListener=(_event,fn)=>{sandbox.callback=fn;};
 vm.runInNewContext(source.slice(start,end+indent+5),sandbox);
 return sandbox.callback;
}
(async()=>{
 for(const engine of ['llm','deepl','bing','google','multi']){
  const calls=[],nodes={testTrRes:{style:{}}};
  const callback=listener('testTr',2,{nodes,S:{cfg:{engine,sl:'auto',tl:'pt'}},ENG_NAMES:{},
   rpc:async(method,params)=>{calls.push({method,params});return 'Olá, mundo';}});
  await callback();assert.equal(calls[0].method,'translateWithEngine');assert.equal(calls[0].params.engine,engine);passed++;
 }
 const calls=[],nodes={mTitle:{value:'A traveler arrives'},mTitleTr:{value:''},mTitleTrBtn:{textContent:'Translate',disabled:false}};
 await listener('mTitleTrBtn',2,{nodes,S:{cfg:{engine:'deepl'}},log(){},rpc:async(method,params)=>{calls.push({method,params});return 'Um viajante chega';}})();
 assert.equal(calls[0].params.engine,'deepl');assert.equal(nodes.mTitleTr.value,'Um viajante chega');passed++;
 const pending=new Set(),button={textContent:'Translate',disabled:false};let removed=false;
 const element={style:{},remove(){removed=true;}};
 await listener('mPreTranslate',2,{nodes:{mPreTranslate:button},key:'fixture',lastLogId:0,
  document:{createElement:()=>element,body:{appendChild(){},contains:()=>false,removeChild(){}}},
  rpc:async()=>{throw Error('Synthetic failure');},setInterval(){pending.add(1);return 1;},clearInterval:id=>pending.delete(id),
  log(){},alert(){}})();
 assert.equal(pending.size,0);assert(removed);assert.equal(button.disabled,false);passed++;
 const start=source.indexOf('async function getSelectedGameKey()');
 const end=source.indexOf('/** Connects',start);
 const selection={S:{gameKeys:['a','b'],games:{a:{libConf:{title:'A'}},b:{libConf:{title:'B'}}}},log(){},showToast(){},tr:x=>x,showDialog:async(_,buttons)=>{selection.labels=buttons.map(b=>b.label);return null;}};
 const choose=vm.runInNewContext(source.slice(start,end)+'; getSelectedGameKey',selection);
 assert.equal(await choose(),null);assert.deepEqual([...selection.labels],['A','B','Cancel']);
 selection.showDialog=async(_,buttons)=>buttons[1].value;assert.equal(await choose(),'b');passed++;
 // Front-end review 2026-12-22: each case below failed on the previous page code.
 const cut=(from,to)=>{const a=source.indexOf(from),b=source.indexOf(to,a);assert(a>=0&&b>a,from);return source.slice(a,b);};
 {// Settings that could not be read are never overwritten with defaults.
  const sent=[],box={S:{},_lang:'en',$:()=>({value:'',checked:false}),updateEngineVisibility(){},applyTheme(){},renderGames(){},log(){},t:x=>x,
   rpc:async method=>{sent.push(method);if(method==='loadCfg')throw Error('offline');return {ok:true};}};
  const page=vm.runInNewContext(cut('async function loadCfg()','function saveCfgFromScreen()')+'; ({loadCfg,saveCfg})',box);
  await page.loadCfg();await assert.rejects(page.saveCfg());assert(!sent.includes('saveCfg'));passed++;
 }
 {// A game that was not stored is not announced as added; the same game is not added twice.
  const toasts=[];let stored=0,fail=true;
  const box={S:{games:{},gameKeys:[]},console,renderGames(){},updSB(){},log(){},openEdit(){},basename:x=>x.split('\\').pop().replace(/\.exe$/,''),
   showToast:(m,k)=>toasts.push([m,k]),detectEngine:async()=>'mv',rpc:async()=>{if(fail)return false;stored++;return true;}};
  const add=vm.runInNewContext(cut('async function saveGame(','async function delGame(')+cut('async function addGameFromExe(','let currentTab')+'; addGameFromExe',box);
  await add('C:\\G\\Synthetic.exe');assert(!toasts.some(x=>x[1]==='success'));
  fail=false;await add('C:\\G\\Synthetic.exe');await add('c:/g/synthetic.exe');
  assert.equal(stored,1);assert.equal(box.S.gameKeys.length,1);passed++;
 }
 {// A save is deleted only after the person confirms, and a refusal is told.
  const calls=[],toasts=[];let answer=false,click;
  const part=cut('  qsa(".svDel").forEach','  // Open saves directory');
  const box={qsa:()=>[{addEventListener:(_e,fn)=>{click=fn;}}],customConfirm:async()=>answer,renderSaves(){},showToast:m=>toasts.push(m),
   rpc:async m=>{calls.push(m);return false;}};
  vm.runInNewContext(part.slice(0,part.lastIndexOf('}\n\n/**')),box);
  const row={dataset:{key:'a',file:'file1.rpgsave'}},event={stopPropagation(){}};
  await click.call(row,event);assert.equal(calls.length,0);
  answer=true;await click.call(row,event);assert.deepEqual(calls,['deleteSave']);assert.equal(toasts.length,1);passed++;
 }
 {// A long job is followed to its end (it used to be dropped after 3600 checks).
  let checks=0;const box={S:{},m:{classList:{contains:()=>false}},key:'a',$:()=>null,tr:x=>x,JOB_STAGES:{},setTimeout:fn=>fn(),
   rpc:async()=>({ok:true,job:{state:++checks>5000?'COMPLETED':'TRANSLATING'}})};
  const poll=vm.runInNewContext(cut('  async function pollJob(','  // Follows one job')+'; pollJob',box);
  assert.equal((await poll('j')).status,'completed');
  box.rpc=async()=>({ok:true,job:{state:'TRANSLATING',active:false}});
  assert.equal((await poll('j')).status,'the job stopped without a result');passed++;
 }
 {// Only error lines are red in the log.
  const css=fs.readFileSync(path.join(__dirname, '../../../ui/styles/base.css'),'utf8');
  // The page is one long template: a lost <div> moves the status bar out of the window.
  const app=require('../../screenSource').screenSource();
  const page=app.slice(app.indexOf('$("root").innerHTML = `'));const markup=page.slice(0,page.indexOf('`;'));
  assert(markup.length>10000);assert.strictEqual((markup.match(/<div\b/g)||[]).length,(markup.match(/<\/div>/g)||[]).length);
  for(const file of [...require('../../screenSource').screenFiles(),'i18n.js','imageTranslation.js'])assert(!/\p{Extended_Pictographic}/u.test(fs.readFileSync(path.join(__dirname, '../../../ui',file),'utf8')),file+' has an emoji');passed++;
  assert(!css.includes('.le.le{'));assert(css.includes('.le.lx{color:var(--red)}'));passed++;
 }
 {// Every launcher phrase has a Portuguese version, and a normal start keeps its window hidden.
  const cs=fs.readFileSync(path.join(__dirname, '../../../launcher/OpenTranslatorLauncher.cs'),'utf8');
  const phrases=new Set([...cs.matchAll(/\{ "((?:[^"\\]|\\.)*)", "/g)].map(match=>match[1]));
  const used=[...cs.matchAll(/Ui\.T\("((?:[^"\\]|\\.)*)"\)/g)].map(match=>match[1]);
  const titles=[...cs.matchAll(/Id = "\w+", Title = "([^"]+)"/g),...cs.matchAll(/SetError\("\w+", "([^"]+)"/g)].map(match=>match[1]);
  assert(used.length>20);assert.strictEqual(titles.length,20);
  for(const phrase of [...used,...titles])assert(phrases.has(phrase),'no Portuguese for: '+phrase);
  assert(/if \(!isDebugMode\)\s*\{\s*quiet = true;/.test(cs));passed++;
 }
 {// The program carries the icon, and the icon has the small sizes that Windows shows.
  assert(/\/win32icon:/.test(fs.readFileSync(path.join(__dirname, '../../../tools/package_release.js'),'utf8')));
  const icon=fs.readFileSync(path.join(__dirname, '../../../resources/OpenTranslator.ico'));
  const sizes=Array.from({length:icon.readUInt16LE(4)},(_,i)=>icon[6+16*i]||256);
  for(const size of [16,32,48,256])assert(sizes.includes(size),'icon size missing: '+size);
  assert(icon.equals(fs.readFileSync(path.join(__dirname, '../../../ui/favicon.ico'))));passed++;
 }
 console.log(`pass=${passed} fail=0`);
})().catch(error=>{console.error(error);process.exitCode=1;});

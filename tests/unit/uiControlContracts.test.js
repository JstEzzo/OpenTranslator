'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const source=fs.readFileSync(path.join(__dirname,'../../ui/app.js'),'utf8');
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
 await listener('mTitleTrBtn',4,{nodes,S:{cfg:{engine:'deepl'}},log(){},rpc:async(method,params)=>{calls.push({method,params});return 'Um viajante chega';}})();
 assert.equal(calls[0].params.engine,'deepl');assert.equal(nodes.mTitleTr.value,'Um viajante chega');passed++;
 const pending=new Set(),button={textContent:'Translate',disabled:false};let removed=false;
 const element={style:{},remove(){removed=true;}};
 await listener('mPreTranslate',4,{nodes:{mPreTranslate:button},key:'fixture',lastLogId:0,
  document:{createElement:()=>element,body:{appendChild(){},contains:()=>false,removeChild(){}}},
  rpc:async()=>{throw Error('Synthetic failure');},setInterval(){pending.add(1);return 1;},clearInterval:id=>pending.delete(id),
  log(){},alert(){}})();
 assert.equal(pending.size,0);assert(removed);assert.equal(button.disabled,false);passed++;
 const start=source.indexOf('  async function getSelectedGameKey()');
 const end=source.indexOf('  // RPA Extract',start);
 const selection={S:{gameKeys:['a','b'],games:{a:{libConf:{title:'A'}},b:{libConf:{title:'B'}}}},log(){},showToast(){},prompt:()=>null};
 const choose=vm.runInNewContext(source.slice(start,end)+'; getSelectedGameKey',selection);
 assert.equal(await choose(),null);selection.prompt=()=> '2';assert.equal(await choose(),'b');passed++;
 console.log(`pass=${passed} fail=0`);
})().catch(error=>{console.error(error);process.exitCode=1;});

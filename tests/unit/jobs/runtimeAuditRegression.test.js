'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),vm=require('vm'),EventEmitter=require('events');
const root=path.resolve(__dirname, '../../..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'opent-runtime-audit-'));
let passed=0;
function ownershipScenario({time='100',executable='C:\\Windows\\node.exe',alive=true}={}){
 let registration=true;
 const fakeFs={existsSync:()=>false,mkdirSync(){},writeFileSync(){}};
 const child={spawnSync(_command,args){
  const script=args.at(-1);
  if(script.includes('.StartTime'))return registration?{status:0,stdout:'100'}:time===null?{status:1,stdout:''}:{status:0,stdout:time};
  if(script.includes('.Path'))return executable?{status:0,stdout:executable}:{status:1,stdout:''};
  return {status:0,stdout:'synthetic node'};
 }};
 const module={exports:{}};
 const sandbox={module,exports:module.exports,__dirname:path.join(root,'src/core'),global:{ROOT:temp,DATA_DIR:temp},
  process:{platform:'win32',pid:1,kill(){if(!alive)throw Object.assign(new Error('No such process'),{code:'ESRCH'});return true;}},
  require(name){if(name==='fs')return fakeFs;if(name==='child_process')return child;return require(name);}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'src/core/running/ownedProcessRegistry.js'),'utf8'),sandbox);
 const registry=new module.exports.OwnedProcessRegistry();registry.register({pid:123,once(){}},{executable:'C:\\Windows\\node.exe'});
 registration=false;
 return registry.verifyPidIntegrity(123);
}
(async()=>{
 const missing=ownershipScenario({time:null});
 assert.equal(missing.safe,false);assert.equal(missing.reason,'CURRENT_START_TIME_UNREADABLE');passed++;
 const allUnreadable=ownershipScenario({time:null,executable:null});
 assert.equal(allUnreadable.safe,false);assert.notEqual(allUnreadable.reason,'PROCESS_ALREADY_EXITED');passed++;
 assert.equal(ownershipScenario({time:'200'}).reason,'PID_REUSE_DETECTED_START_TIME');passed++;
 assert.equal(ownershipScenario({alive:false,time:null,executable:null}).reason,'PROCESS_ALREADY_EXITED');passed++;
 assert.equal(ownershipScenario().safe,true);passed++;

 for(const engine of ['renpy','mv']){
  const gameDir=path.join(temp,engine);fs.mkdirSync(path.join(gameDir,'data'),{recursive:true});
  const exe=path.join(gameDir,'Game.exe');fs.writeFileSync(exe,'synthetic executable, never run');
  fs.writeFileSync(path.join(gameDir,'index.html'),'<html><head></head><body></body></html>');
  let pipelineCalls=0,spawns=0,backups=0;
  const partial=()=>{pipelineCalls++;return Promise.resolve({success:false,status:'INCOMPLETE',appliedCount:10,error:'Coverage unknown'});};
  const globalState={ROOT:temp,DATA_DIR:temp,GL_DIR:temp,log(){},launchedProc:null};
  const module={exports:{}};
  const sandbox={module,exports:module.exports,__dirname:path.join(root,'src/services'),global:globalState,console,
   process:{platform:'win32',pid:1,env:{}},setTimeout(){return {unref(){}};},clearTimeout(){},
   require(name){
    if(name==='../core/gameService')return {pipeline:{run:partial}};
    if(name==='../core/detection/engineDetector')return {};
    if(name==='../core/translationPipeline')return class {run(){return partial();}};
    if(name==='../core/jobs/shutdownCoordinator')return {isShuttingDown:()=>false,restorePendingGame:async()=>({ok:true})};
    if(name==='../core/running/ownedProcessRegistry')return {register:()=>({ok:true})};
    if(name==='../core/gameEngine')return {ENGINES_DEF:{mv:{js:true}},detectEngine:()=>engine,findDataDir:()=>path.join(gameDir,'data'),
     getHookDll:()=>null,checkProcessRunning:()=>({running:false}),backupGameData(){backups++;return path.join(temp,'overlay-backup');}};
    if(name==='../engines/rpgmaker/extractor')return {};
    if(name==='./cache')return {loadCfg:()=>({sl:'en',tl:'pt',engine:'google'})};
    if(name==='../translation/translator')return {};
    if(name==='../engines/renpy/renpyAppDataResolver')return {resolveGameAppDataDir:()=>({success:true,appDataDir:path.join(gameDir,'appdata')})};
    if(name==='./rpcResponse')return require('../../../src/services/rpcResponse');
    if(name==='child_process')return {spawn(file){spawns++;const child=new EventEmitter();child.pid=123;child.spawnfile=file;return child;},spawnSync(){throw Error('Unexpected real probe');}};
    return require(name);
   }};
  vm.runInNewContext(fs.readFileSync(path.join(root,'src/services/rpcHandlers.js'),'utf8'),sandbox);
  const handlers=module.exports.handlers;
  handlers.loadGames=()=>({games:{fixture:{constArgs:{engine,gameExe:exe},libConf:{title:'Synthetic '+engine}}}});
  const result=await handlers.launchGame({key:'fixture'});
  assert.equal(result.pid,123);assert.equal(spawns,1);
  assert.equal(pipelineCalls,0,'Play must not start or require a translation job');
  if(engine==='mv')assert.equal(backups,1,'Overlay backup still occurs');
  passed++;
  if(engine==='renpy'){
   const saveDir=path.join(gameDir,'appdata');fs.mkdirSync(saveDir);fs.writeFileSync(path.join(saveDir,'slot.save'),'Synthetic save');
   assert.equal(handlers.openSaveFolder({gameKey:'missing',path:'C:\\unrelated'}),false);
   assert.equal(handlers.listSaves({gameKey:'fixture'})[0].name,'slot.save');
   assert.equal(handlers.openSaveFolder({gameKey:'fixture'}),true);
   passed++;
  }
 }
 console.log(`pass=${passed} fail=0`);
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
 const target=path.resolve(temp);if(target.startsWith(path.resolve(os.tmpdir())+path.sep))fs.rmSync(target,{recursive:true,force:true});
});

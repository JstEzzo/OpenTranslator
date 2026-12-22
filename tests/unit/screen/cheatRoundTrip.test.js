'use strict';
const assert=require('assert');const fs=require('fs');const path=require('path');const os=require('os');const vm=require('vm');const http=require('http');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'opent-cheat-loop-'));
global.ROOT=path.resolve(__dirname, '../../..');global.DATA_DIR=directory;global.GL_DIR=path.join(directory,'library');global.CFG_PATH=path.join(directory,'config.json');global.log=()=>{};global.serverLogs=[];
const {startHookServer,stopHookServer}=require('../../../src/services/cheatServer');
const {handlers}=require('../../../src/services/rpcHandlers');
function post(port,state){return new Promise((resolve,reject)=>{const body=JSON.stringify(state);const req=http.request({host:'127.0.0.1',port,path:'/cheat_poll',method:'POST',headers:{'Content-Type':'application/json'}},res=>{let data='';res.on('data',c=>data+=c);res.on('end',()=>{try{resolve(JSON.parse(data));}catch(e){reject(e);}});});req.on('error',reject);req.end(body);});}
async function main(){let passed=0;let running=false;
 try{
 const hook=await startHookServer(0);running=true;const port=hook.server.address().port;
 // A runtime hook (Ren'Py) posts its state and receives the queued commands in the reply.
 global.pendingCheatCommands=[];global.lastGameState=null;
 let reply=await post(port,{engine:'renpy',gold:25});
 assert.strictEqual(handlers.getGameState().connected,true);assert.strictEqual(global.lastGameState.gold,25);passed++;
 const sent=handlers.sendCheatCommand({code:'store.money = 100'});assert.notStrictEqual(sent.ok,false,JSON.stringify(sent));
 reply=await post(port,{engine:'renpy',gold:25});
 assert.ok(JSON.stringify(reply).includes('store.money = 100'),JSON.stringify(reply));assert.strictEqual(global.pendingCheatCommands.length,0);passed++;
 global.activeCheatSocket={readyState:1,send(){throw new Error('closed during send');}};global.pendingCheatCommands=Array.from({length:200},()=>({code:'x=1'}));
 const full=handlers.sendCheatCommand({code:'x=2'});assert.strictEqual(full.ok,false);assert.strictEqual(global.pendingCheatCommands.length,200);passed++;
 console.log(`pass=${passed} fail=0`);
 }finally{global.activeCheatSocket=null;if(running)await stopHookServer();require('../../../src/services/cache').closeDb();const memory=require('../../../src/core/quality/translationMemory');if(memory.db?.open)memory.db.close();fs.rmSync(directory,{recursive:true,force:true});}}
main().catch(e=>{console.error(e);console.log('pass=0 fail=1');process.exitCode=1;});

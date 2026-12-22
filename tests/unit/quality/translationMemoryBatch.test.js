'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
global.DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'ot-memory-batch-'));
const singleton=require('../../../src/core/quality/translationMemory');
const Memory=singleton.TranslationMemory2;
let pass=0,fail=0;
function test(name,fn){try{fn();pass++;console.log('ok '+name);}catch(e){fail++;console.error('FAIL '+name+': '+e.message);}}
const options={langSource:'en',langTarget:'pt',scope:'game',gameId:'test'};
const entries=[{source:'The traveler arrives at the village.',translated:'O viajante chega à aldeia.',options},{source:'The old tower is near the forest.',translated:'A torre antiga fica perto da floresta.',options}];
const memory=new Memory(path.join(global.DATA_DIR,'batch.sqlite'));
try{
test('batch writes inside a transaction and survives a separate connection',()=>{
 assert.equal(memory.hasSqlite,true);
 // sqlite trace via transaction state at actual INSERT calls, not a mocked database.
 const prepare=memory.db.prepare.bind(memory.db);let transactionWrites=0;
 memory.db.prepare=function(sql){const statement=prepare(sql);if(/^\s*INSERT INTO translations/.test(sql)){const run=statement.run.bind(statement);statement.run=(...args)=>{if(memory.db.inTransaction)transactionWrites++;return run(...args);};}return statement;};
 memory.storeMany(entries);assert.equal(transactionWrites,2);assert.equal(memory.db.inTransaction,false);
 const reopened=new Memory(memory.dbPath);try{assert.equal(reopened.lookup(entries[0].source,options),entries[0].translated);assert.equal(reopened.lookup(entries[1].source,options),entries[1].translated);}finally{reopened.db.close();}
 memory.db.prepare=prepare;
});
test('failed second insert rolls back SQL and in-memory visibility',()=>{
 const before=memory.db.prepare('SELECT count(*) AS n FROM translations').get().n;
 memory.db.exec("CREATE TRIGGER reject_bad BEFORE INSERT ON translations WHEN NEW.source_text LIKE 'A broken%' BEGIN SELECT RAISE(ABORT, 'injected write failure'); END");
 const first={source:'A fresh traveler arrives at the village.',translated:'Um novo viajante chega à aldeia.',options};
 assert.throws(()=>memory.storeMany([first,{source:'A broken road crosses the forest.',translated:'Uma estrada quebrada atravessa a floresta.',options}]),/injected write failure/);
 assert.equal(memory.db.prepare('SELECT count(*) AS n FROM translations').get().n,before);
 assert.equal(memory.lookup(first.source,options),null);assert.equal(memory.db.inTransaction,false);
 memory.db.exec('DROP TRIGGER reject_bad');
 memory.storeMany([first]);assert.equal(memory.lookup(first.source,options),first.translated);
});
test('invalid translations stay excluded in a batch',()=>{
 const count=memory.db.prepare('SELECT count(*) AS n FROM translations').get().n;
 memory.storeMany([{source:'Identical',translated:'Identical',options},{source:null,translated:'Texto',options}]);
 assert.equal(memory.db.prepare('SELECT count(*) AS n FROM translations').get().n,count);
});
test('fallback memory accepts batches with language isolation',()=>{
 const fallback=new Memory(path.join(global.DATA_DIR,'fallback.sqlite'));fallback.db.close();fallback.hasSqlite=false;
 fallback.storeMany(entries);assert.equal(fallback.lookup(entries[0].source,options),entries[0].translated);
 assert.equal(fallback.lookup(entries[0].source,{...options,langTarget:'fr'}),null);
});
test('non-array batches are rejected before writes',()=>{assert.throws(()=>memory.storeMany(null),/array/i);});
}finally{memory.db.close();singleton.db.close();console.log(`pass=${pass} fail=${fail}`);process.exitCode=fail?1:0;}

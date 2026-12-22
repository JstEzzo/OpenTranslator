"use strict";
// Audit 2026-12-15: index.html's <title> (the window title while the game
// loads) stayed in the source language. Synthetic folder only.
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const PageTitle=require('../../../src/engines/rpgmaker/pageTitle');
const TITLE='\u4fee\u9053\u5973\u3068\u5442\u3044';
const make=html=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ot-title-'));fs.mkdirSync(path.join(dir,'www'));fs.writeFileSync(path.join(dir,'www','index.html'),html);return dir;};
const texts=[{id:'t',file:'www/data/System.json',keys:['gameTitle'],original:TITLE}];
let passed=0;const check=(name,fn)=>{fn();passed++;console.log('  ok   '+name);};
check('the window title follows the translated game title',()=>{
 const dir=make('<html><head><title>'+TITLE+'</title></head></html>');
 assert(PageTitle.update(dir,texts,new Map([['t','A Freira & a Maldi\u00e7\u00e3o']])));
 assert(fs.readFileSync(path.join(dir,'www','index.html'),'utf8').includes('<title>A Freira &amp; a Maldi\u00e7\u00e3o</title>'));
});
check('a title still in a CJK script follows it too',()=>{
 const dir=make('<title>\u4fee\u9053\u5973\u7d22\u83f2\u4e0e\u9b54\u5973\u7684\u8bc5\u5492 Append</title>');
 assert(PageTitle.update(dir,texts,new Map([['t','A Freira']])));
 assert(fs.readFileSync(path.join(dir,'www','index.html'),'utf8').includes('<title>A Freira</title>'));
});
check('another title is left alone',()=>{
 const dir=make('<html><head><title>Loader</title></head></html>');
 assert.strictEqual(PageTitle.update(dir,texts,new Map([['t','A Freira']])),null);
 assert(fs.readFileSync(path.join(dir,'www','index.html'),'utf8').includes('<title>Loader</title>'));
});
check('no translation of the title changes nothing',()=>{
 const dir=make('<title>'+TITLE+'</title>');
 assert.strictEqual(PageTitle.update(dir,texts,new Map()),null);
});
console.log(`pass=${passed} fail=0`);

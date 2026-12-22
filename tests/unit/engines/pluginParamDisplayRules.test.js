"use strict";
// Audit 2026-12-14: plugin parameters shown on screen that stayed in the
// source language on a Chinese MV game (title menu "credits" command, status
// labels, map travel spots). Rules checked by name and declared type only.
const assert=require('assert');
const A=require('../../../src/engines/rpgmaker/pluginAnnotations');
const shown=(field,type='',top=field)=>A.isDisplayField({top,field,type});
const cases=[
 ['a menu command label',()=>assert(shown('creditsCommand'))&&assert(shown('greedCommand'))],
 ['an ex-parameter code holds its shown name',()=>{assert(shown('hit','','XPARAM Name'));assert(shown('cri'));}],
 ['"@type text" is a text field',()=>{assert(shown('SpotName','text'));assert(shown('TravelName','text'));}],
 ['a leading shown-text word',()=>{assert(shown('txtSubject_1'));assert(shown('Title_PlayTime','string'));}],
 ['one word ending in text',()=>assert(shown('loadtext'))],
 ['a Japanese name that says text',()=>{assert(shown('\u30d8\u30eb\u30d7\u30c6\u30ad\u30b9\u30c8'));assert(shown('\u8868\u793a\u540d'));}],
 ['files, fonts, keys and plugin commands stay',()=>{
   assert(!shown('picName_3'));assert(!shown('Font Name'));assert(!shown('pluginCommand'));assert(!shown('context'));
   assert(!shown('Choice Help Commands','string'));assert(!shown('\u30d5\u30a1\u30a4\u30eb\u540d'));
   assert(!shown('\u30c6\u30ad\u30b9\u30c8\u8272'));assert(!shown('triggerButton','combo'));assert(!shown('imageName','file'));}],
];
let passed=0;
for(const [name,fn] of cases){try{fn();passed++;console.log('  ok   '+name);}catch(e){console.log('  FAIL '+name+'\n       '+e.message);process.exitCode=1;}}
console.log(`pass=${passed} fail=${cases.length-passed}`);

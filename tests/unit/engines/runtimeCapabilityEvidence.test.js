'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const Unreal=require('../../../src/engines/unreal/unrealAdapter');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'opent-evidence-'));let pass=0;
try{
 const unreal=path.join(root,'unreal'),loc=path.join(unreal,'MyGame','Content','Localization','Game','en');fs.mkdirSync(loc,{recursive:true});fs.writeFileSync(path.join(loc,'Game.locres'),'fixture');const adapter=new Unreal;assert.equal(adapter.getCapabilities(unreal).nativeLocalization,true);pass++;
 fs.unlinkSync(path.join(loc,'Game.locres'));assert.equal(adapter.getCapabilities(unreal).nativeLocalization,false);assert.equal(adapter.getCapabilities(path.join(root,'absent')).nativeLocalization,false);pass++;
 console.log(`pass=${pass} fail=0`);
}finally{fs.rmSync(root,{recursive:true,force:true});}

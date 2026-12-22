'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const {StagingPolicy}=require('../../../src/core/backup/stagingPolicy');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'opent-stage-audit-'));
try{
 const base=path.join(root,'stages'),sibling=base+'-outside',game=path.join(root,'game');
 fs.mkdirSync(sibling);fs.writeFileSync(path.join(sibling,'keep.txt'),'Keep this file');
 fs.mkdirSync(game);fs.writeFileSync(path.join(game,'Game.exe'),'Synthetic file, never executed');
 const policy=new StagingPolicy({stagingBase:base});
 assert.throws(()=>policy.cleanupStaging(sibling),/SAFETY/);assert(fs.existsSync(path.join(sibling,'keep.txt')));
 assert.throws(()=>policy.cleanupStaging(base),/SAFETY/);
 assert.throws(()=>policy.createStaging(game,'../escape'),/Invalid/);
 assert.throws(()=>policy.createStaging(root,'recursive'),/inside/);
 const staged=policy.createStaging(game,'valid');assert(staged.success);
 assert(fs.existsSync(path.join(staged.stagingDir,'Game.exe')));
 assert(policy.cleanupStaging(staged.stagingDir).success);
 assert(fs.existsSync(path.join(game,'Game.exe')));
 const deep=path.join(game,'.hidden','one','two','three','four','five');fs.mkdirSync(deep,{recursive:true});
 const deepFile=path.join(deep,'dialogue.txt');fs.writeFileSync(deepFile,'Before');
 const manifest=policy.generateManifest(game);assert(manifest.has(path.relative(game,deepFile)));
 fs.writeFileSync(deepFile,'After');assert.equal(policy.verifyOriginalUntouched(game,manifest).untouched,false);
 assert.throws(()=>policy.generateManifest(game,1),/omit/);
 console.log('pass=6 fail=0');
}finally{
 if(path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep))fs.rmSync(root,{recursive:true,force:true});
}

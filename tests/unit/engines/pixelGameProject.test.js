'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const project=require('../../../src/engines/cocos/pixelGameProject');
const Adapter=require('../../../src/engines/cocos/cocos2dxAdapter');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'opent-pgmmv-'));
global.log=()=>{};
(async()=>{
 const fixture={version:'1.0.6',gameInformation:{title:'Example Game',description:'Explore the forest.',author:'Developer',mainLanguage:'en_US'},
  imageList:[{id:1,filename:'img/menu.png'}],fontList:[{id:2,imageFontFlag:true}],pluginList:[{id:3,enabled:true}],
  textList:[{id:1,children:[{id:2,name:'internal_key',text:{en_US:'Hello traveler',ja_JP:'こんにちは'}}]}],objectList:[{script:'keepCode()',asset:'hello.png'}]};
 fs.mkdirSync(path.join(root,'Resources/data'),{recursive:true});
 fs.writeFileSync(path.join(root,'Resources/data/info.json'),'{}');
 fs.writeFileSync(path.join(root,'libcocos2d.dll'),'');
 const filename=path.join(root,project.FILE);
 const original=project.encode(Buffer.from(JSON.stringify(fixture)));
 fs.writeFileSync(filename,original);
 const detection=await require('../../../src/core/detection/engineDetector').detect(root);
 assert.equal(detection.engine,'cocos2dx');assert.equal(detection.resourceFormat,'pixelgamemaker');
 for(let length=1;length<65;length++){
  const plain=Buffer.alloc(length,65);assert(project.decode(project.encode(plain)).equals(plain));
 }
 assert.throws(()=>project.decode(Buffer.from('enc\x10')),/Invalid/);
 const adapter=new Adapter(),extracted=await adapter.extract(root);
 const protectedControls=adapter.codeProtector.protect('\\S[+5]Hello \\C[#ff0000]traveler','pixelgamemaker');
 assert.equal(protectedControls.tokens.length,2);
 assert(!protectedControls.protectedText.includes('\\S[+5]'));
 assert.equal(extracted.count,4);assert(extracted.texts.every(t=>!['keepCode()','Developer','en_US'].includes(t.original)));
 assert.equal(extracted.diagnostics.imageCount,1);
 assert.equal(extracted.diagnostics.bitmapFonts,1);
 assert.equal(extracted.diagnostics.enabledPlugins,1);
 const diagnostics=await adapter.getDiagnostics(root);
 assert.equal(diagnostics.readiness,'READY_PARTIAL');
 const row=extracted.texts.find(t=>t.locale==='en_US');
 const description=extracted.texts.find(t=>t.keys.join('/')==='gameInformation/description');
 const output=new Map([[row.id,'Olá, viajante'],[description.id,'Explore a floresta.']]);
 assert.equal((await adapter.validate(root,extracted.texts,output)).valid,true);
 const result=await adapter.apply(root,extracted.texts,output);
 assert(Array.isArray(result.fileHashes));
 assert.equal(result.count,2);
 const actual=project.read(root).project;
 assert.equal(actual.textList[0].children[0].text.en_US,'Olá, viajante');
 assert.equal(actual.textList[0].children[0].text.ja_JP,'こんにちは');
 assert.deepStrictEqual(actual.objectList,fixture.objectList);
 assert.equal(actual.gameInformation.description,'Explore a floresta.');
 assert.equal(actual.gameInformation.mainLanguage,'en_US');
 assert.equal((await adapter.validate(root,extracted.texts,output)).valid,false);
 const after=fs.readFileSync(filename);
 await assert.rejects(()=>adapter.apply(root,extracted.texts,new Map([[row.id,'Bem-vindo']])),/source changed/);
 assert(fs.readFileSync(filename).equals(after));
 const restored=await adapter.rollback(root);assert(restored.success);assert(fs.readFileSync(filename).equals(original));
 // Plain project exports use the same adapter and retain their encoding.
 fs.writeFileSync(filename,JSON.stringify(fixture));
 const plain=await adapter.extract(root),plainRow=plain.texts.find(t=>t.locale==='en_US');
 await adapter.apply(root,plain.texts,new Map([[plainRow.id,'Olá, viajante']]));
 assert.equal(fs.readFileSync(filename,'utf8')[0],'{');
 assert.equal(JSON.parse(fs.readFileSync(filename,'utf8')).textList[0].children[0].text.en_US,'Olá, viajante');
 const resourceModule=require('../../../src/engines/cocos/pixelGameResources');
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 fs.mkdirSync(path.join(root,'Resources/img'),{recursive:true});
 const imageFile=path.join(root,'Resources/img/menu.png');fs.writeFileSync(imageFile,project.encode(image));
 const resources=await adapter.extractResources(root);assert.equal(resources.count,1);
 const exported=adapter.readImageResource(root,1);assert(exported.data.equals(image));
 assert.deepStrictEqual(resourceModule.pngInfo(exported.data),{width:1,height:1});
 assert.throws(()=>adapter.replaceImageResource(root,1,image,'wrong-hash'),/source changed/);
 const damaged=Buffer.from(image);damaged[30]^=1;
 assert.throws(()=>adapter.replaceImageResource(root,1,damaged,exported.sourceHash),/checksum/);
 const replacement=adapter.replaceImageResource(root,1,image,exported.sourceHash);
 assert(replacement.success&&replacement.sessionId);
 assert(project.decode(fs.readFileSync(imageFile)).equals(image));
 assert((await adapter.rollback(root,{sessionId:replacement.sessionId})).success);
 console.log('pass=11 fail=0');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
 const resolved=path.resolve(root);if(resolved.startsWith(path.resolve(os.tmpdir())+path.sep))fs.rmSync(resolved,{recursive:true,force:true});
});

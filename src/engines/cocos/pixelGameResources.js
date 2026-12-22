'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const Project=require('./pixelGameProject');
const {resolveInsideRoot,startApplyContract}=require('../../core/backup/applyContract');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
function inventory(gameDir){
 const {project}=Project.read(gameDir),resources=[];
 function walk(rows){for(const row of rows||[]){
  if(row.folder){walk(row.children);continue;}
  if(typeof row.filename!=='string')continue;
  const file=path.posix.join('Resources',row.filename.replace(/\\/g,'/'));
  if(!resolveInsideRoot(gameDir,file))throw Error('Resource path escapes game directory');
  resources.push({id:row.id,name:row.name,file,type:'image',columns:row.horzDivCount||1,rows:row.vertDivCount||1,
   exists:fs.existsSync(path.join(gameDir,file)),requiresTextInspection:true});
 }}walk(project.imageList);
 return resources;
}
function read(gameDir,id){
 const resource=inventory(gameDir).find(row=>String(row.id)===String(id));
 if(!resource||!resource.exists)throw Error('Image resource not found');
 const original=fs.readFileSync(path.join(gameDir,resource.file));
 return {...resource,sourceHash:hash(original),encoded:original.toString('ascii',0,3)==='enc',data:Project.decode(original)};
}
function pngInfo(data){
 if(!Buffer.isBuffer(data)||data.length<45||data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Expected a PNG image');
 let position=8,ended=false,dimensions;
 while(position+12<=data.length){
  const length=data.readUInt32BE(position),end=position+12+length;
  if(end>data.length)throw Error('Truncated PNG image');
  const type=data.toString('ascii',position+4,position+8);
  let crc=0xffffffff;
  for(let i=position+4;i<position+8+length;i++){
   crc^=data[i];for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  if(((crc^0xffffffff)>>>0)!==data.readUInt32BE(end-4))throw Error('PNG checksum mismatch');
  if(position===8){
   if(type!=='IHDR'||length!==13)throw Error('Invalid PNG header');
   dimensions={width:data.readUInt32BE(position+8),height:data.readUInt32BE(position+12)};
  }
  position=end;
  if(type==='IEND'){ended=true;break;}
 }
 if(!ended||position!==data.length||!dimensions.width||!dimensions.height)throw Error('Incomplete PNG image');
 return dimensions;
}
function replace(gameDir,id,data,expectedHash,backupManager){
 const resource=read(gameDir,id);
 if(!expectedHash||resource.sourceHash!==expectedHash)throw Error('Image source changed; export again');
 const before=pngInfo(resource.data),after=pngInfo(data);
 if(before.width!==after.width||before.height!==after.height)throw Error('Sprite atlas dimensions must be preserved');
 const filename=path.join(gameDir,resource.file);
 const backup=backupManager.createSessionBackup(gameDir,[filename],{engine:'cocos2dx'});
 if(!backup.success)throw Error('Image backup failed');
 const output=resource.encoded?Project.encode(data):data;
 if(!Project.decode(output).equals(data))throw Error('Image reconstruction failed');
 if(hash(fs.readFileSync(filename))!==expectedHash)throw Error('Image source changed during application');
 const temporary=filename+'.opent-'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(temporary,output,{flag:'wx'});fs.renameSync(temporary,filename);}
 finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
 const contract=startApplyContract(gameDir,[{file:resource.file}]);contract.wrote(resource.file,output);
 return contract.finish({success:true,count:1,modifiedFiles:[filename],sessionId:backup.sessionId});
}
module.exports={inventory,read,pngInfo,replace};

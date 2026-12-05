'use strict';
const path=require('path'),{spawnSync}=require('child_process');
const {resolvePythonBinary}=require('../../src/utils/pythonResolver');
const result=spawnSync(resolvePythonBinary(),[path.join(__dirname,'renpyArchiveSafety.test.py')],{encoding:'utf8',windowsHide:true,timeout:30000});
process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||'');
if(result.error)console.error(result.error);
// The repository runner consumes explicit pass/fail counts.
const summary=(result.stderr||'').match(/Ran (\d+) tests?/);
if(result.status===0&&summary)console.log(`pass=${summary[1]} fail=0`);
else console.log('pass=0 fail=1');
process.exitCode=result.status===0?0:1;

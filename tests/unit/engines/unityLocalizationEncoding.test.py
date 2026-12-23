import importlib.util,base64,struct,sys,types
from pathlib import Path
sys.modules.setdefault('UnityPy', types.ModuleType('UnityPy'))
i2_file=Path(__file__).resolve().parents[3]/'src/engines/unity/unity_i2.py'
spec=importlib.util.spec_from_file_location('unity_i2',i2_file)
i2=importlib.util.module_from_spec(spec);spec.loader.exec_module(i2)
def number(value):
 return struct.pack('<I',value)
def text(value):
 data=value.encode('utf-8')
 return number(len(data))+data+bytes((-len(data))%4)
raw=(number(0)*3+number(1)+text('greeting')+number(0)+number(2)+text('こんにちは')+text('Hello')+
     number(2)+bytes(4)+number(0)+number(0)*2+text('')+number(2)+
     text('Japanese')+text('ja')+number(0)+text('English')+text('en')+number(0))
terms,languages=i2.parse(raw,0)
assert languages==[('Japanese','ja'),('English','en')]
assert i2.choose_language(languages,'auto')==1 and i2.choose_language(languages,'ja')==0
assert i2.choose_language(languages,'pt') is None
original,start,end=terms[0][2][1]
assert original=='Hello'
patched=raw[:start]+text('Olá, viajante!')+raw[end:]
updated,_=i2.parse(patched,0)
assert [field[0] for field in updated[0][2]]==['こんにちは','Olá, viajante!']
try:i2.parse(raw[:-2],0);raise AssertionError('Truncated I2 table accepted')
except ValueError:pass
sys.modules['unity_i2']=i2
spec=importlib.util.spec_from_file_location('unity_utage',i2_file.with_name('unity_utage.py'))
utage=importlib.util.module_from_spec(spec);spec.loader.exec_module(utage)
def row(index,cells,comment=0):
 return number(index)+number(len(cells))+b''.join(map(text,cells))+number(0)+number(comment)
book=(number(0)+number(1)+number(3)+
      row(0,['Command','Arg1','Text','English','Voice'])+
      row(1,['Talk','avatar_key','おはよう','Good morning','voice/hello'])+
      row(2,['Talk','avatar_key','内部','Hidden comment','voice/comment'],1)+
      text('another-game-scene')+number(1)+number(0)*4)
sheets=utage.parse(book,0)
assert utage.dialogue_columns(sheets[0])=={2:'auto',3:'en'}
item={'sheetIndex':0,'rowIndex':1,'colIndex':3,'context':'another-game-scene'}
value,start,end=utage.fields(sheets,item)
assert value=='Good morning'
changed=utage.parse(book[:start]+text('Bom dia')+book[end:],0)
assert [cell[0] for cell in changed[0][3][1][1]]==['Talk','avatar_key','おはよう','Bom dia','voice/hello']
for invalid in [dict(item,colIndex=1),dict(item,rowIndex=2)]:
 try:utage.fields(sheets,invalid);raise AssertionError('Technical or commented Utage field accepted')
 except ValueError:pass
spec=importlib.util.spec_from_file_location('unity_text_asset',i2_file.with_name('unity_text_asset.py'))
text_asset=importlib.util.module_from_spec(spec);spec.loader.exec_module(text_asset)
edit=text_asset.edit_text
assert edit('{\n"dialogue":[{"text":"Hello"}],"code":"LoadScene"}', [{
 'format':'json_field','keyPath':'dialogue[0].text','original':'Hello','translation':'Olá'
}]).count('LoadScene') == 1
assert 'Olá' in edit('key,text\r\nintro,"Hello, traveler"\r\n', [{
 'format':'csv_cell','rowIndex':1,'colIndex':1,'original':'Hello, traveler','translation':'Olá, viajante'
}])
assert edit('  Hello \r\nUnchanged\n',[{
 'format':'text_line','line':1,'original':'Hello','translation':'Olá'
}]) == '  Olá \r\nUnchanged\n'
for content,item in [
 ('Changed',{'format':'text_line','line':1,'original':'Hello','translation':'Olá'}),
 ('key,text\nid,Changed',{'format':'csv_cell','rowIndex':1,'colIndex':1,'original':'Hello','translation':'Olá'}),
 ('{"text":"Changed"}',{'format':'json_field','keyPath':'text','original':'Hello','translation':'Olá'}),
]:
 try:edit(content,[item]);raise AssertionError('Stale Unity text accepted')
 except ValueError:pass
# The game folder may be reached by another name (a short Windows name, a junction);
# a junction inside the game must still be refused.
import json,shutil,subprocess,tempfile
sys.path.insert(0,str(i2_file.parent))
import unity_asset_bridge as bridge
base=Path(tempfile.mkdtemp(prefix='ot-unity-link-'))
def link(name,target):
 subprocess.run(['cmd','/c','mklink','/J',str(name),str(target)],check=True,stdout=subprocess.DEVNULL)
def lines(folder):
 folder.mkdir(parents=True);(folder/'lines.txt').write_text('Hello\n',encoding='utf-8')
payload=base/'payload.json'
def write(game,relative):
 payload.write_text(json.dumps({'items':[{'file':relative,'format':'text_line','line':1,'original':'Hello','translation':'Olá'}]}),encoding='utf-8')
 return bridge.inject_into_game(str(game),str(payload))
try:
 lines(base/'game/texts');lines(base/'outside');link(base/'alias',base/'game');link(base/'game/linked',base/'outside')
 done=write(base/'alias','texts/lines.txt')
 assert done['success'] and done['count']==1,done
 assert (base/'game/texts/lines.txt').read_text(encoding='utf-8')=='Olá\n'
 for relative in ['linked/lines.txt','../outside/lines.txt']:
  assert write(base/'game',relative)['success'] is False,relative
  assert write(base/'alias',relative)['success'] is False,relative
 assert (base/'outside/lines.txt').read_text(encoding='utf-8')=='Hello\n'
finally:
 for name in ['game/linked','alias']:
  if (base/name).exists():(base/name).rmdir()
 shutil.rmtree(base)
# A library that writes to standard output must not break the JSON answer.
base=Path(tempfile.mkdtemp(prefix='ot-unity-noise-'))
try:
 (base/'Demo_Data').mkdir();(base/'Demo_Data/resources.assets').write_bytes(bytes(64))
 noisy='''import os,sys,types,runpy
fake=types.ModuleType('UnityPy')
def load(*a,**k):
 os.write(1,b'Error generating type tree\\n');print('noise');raise ValueError('synthetic')
fake.load=load;sys.modules['UnityPy']=fake
bridge=sys.argv[1];sys.argv=[bridge,'--game-dir',sys.argv[2],'--mode','extract']
runpy.run_path(bridge,run_name='__main__')'''
 run=subprocess.run([sys.executable,'-c',noisy,str(i2_file.with_name('unity_asset_bridge.py')),str(base)],capture_output=True)
 assert run.returncode==0,run.stderr.decode('utf-8','replace')
 assert 'texts' in json.loads(run.stdout.decode('utf-8')),run.stdout[:80]
finally:shutil.rmtree(base)
print('pass=20 fail=0')

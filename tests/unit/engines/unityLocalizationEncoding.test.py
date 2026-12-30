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
# One .assets file may hold interface labels and JSON texts: both are written.
sys.path.insert(0,str(i2_file.parent))
spec=importlib.util.spec_from_file_location('unity_asset_bridge',i2_file.with_name('unity_asset_bridge.py'))
bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
calls=[]
class Labels:
 def __init__(self,root):pass
 def inject(self,filename,items):calls.append(('ui',len(items)));return len(items)
kept={name:sys.modules.get(name) for name in ('unity_ui','unity_text_asset')}
sys.modules['unity_ui']=types.SimpleNamespace(UIReader=Labels)
sys.modules['unity_text_asset']=types.SimpleNamespace(inject_file=lambda filename,items:calls.append(('json',len(items))) or len(items))
bridge.UNITYPY_AVAILABLE=True
base=Path(tempfile.mkdtemp(prefix='ot-unity-mixed-'))
try:
 (base/'resources.assets').write_bytes(b'x')
 def send(*kinds):
  (base/'p.json').write_text(json.dumps({'items':[{'file':'resources.assets','format':kind,'pathId':n} for n,kind in enumerate(kinds)]}),encoding='utf-8')
  return bridge.inject_into_game(str(base),str(base/'p.json'))
 res=send('unity_ui','json_field','json_field')
 assert res['success'] and res['count']==3 and sorted(calls)==[('json',2),('ui',1)],(res,calls)
 assert not send('unity_ui','unknown')['success']
finally:
 shutil.rmtree(base)
 for name,module in kept.items():
  if module is None:sys.modules.pop(name,None)
  else:sys.modules[name]=module
# Games with a column per language: one language is read, scene commands never.
sys.modules.pop('unity_language_tables',None)
import unity_language_tables as tables
assert tables.language_of('JP_Text')==('text','ja') and tables.language_of('ChineseSimplified')==('','zh-cn') and tables.language_of('Face_Dana') is None
assert tables.text_columns([['key','Japanese','English']])=={2:'en'} and tables.text_columns([['key','Japanese','English']],'ja')=={1:'ja'}
assert tables.text_columns([['Name','Price'],['Old sword','5']])=={0:None}
# Without a known header, words count and commands do not.
assert tables.text_columns([['Row','Body','Effect'],['1','The gate is open','fade:0.5'],['2','Come with me','shake|3']])=={1:None}
class Asset:
 def __init__(self,path_id,name,text):
  self.path_id=path_id;self.type=types.SimpleNamespace(name='TextAsset');self.data=types.SimpleNamespace(m_Name=name,m_Script=text)
 def read(self):return self.data
stage='Line,Cast,Face_Mira,Effect\n1,Mira Guard,Smile_Open,Fade In'
talk='Index,JP_Speaker,JP_Text,EN_Speaker,EN_Text\n1,ミラ,門が開いた。,Mira,The gate is open.\n2,ミラ,はい,Mira,%s'
def assets(*list_):
 return [Asset(n+1,*item) for n,item in enumerate(list_)]
def read_game(*list_,**options):
 fake=types.SimpleNamespace(load=lambda *a,**k:types.SimpleNamespace(objects=assets(*list_)))
 reader=types.SimpleNamespace(extract=lambda *a:[],failures=[],unsupported_scripts=[],generator_error=None)
 names={'unity_ui':types.SimpleNamespace(UIReader=lambda *a:reader),'unity_i2':types.SimpleNamespace(extract=lambda *a:[]),
  'unity_utage':types.SimpleNamespace(extract=lambda *a:[]),'unity_bundle_text':types.SimpleNamespace(extract=lambda *a,**k:([],[]))}
 kept={name:sys.modules.get(name) for name in names};sys.modules.update(names);bridge.UnityPy=fake
 folder=Path(tempfile.mkdtemp(prefix='ot-unity-tables-'))
 try:
  (folder/'Demo_Data').mkdir();(folder/'Demo_Data/resources.assets').write_bytes(b'x')
  return bridge.extract_from_game(str(folder),**options)
 finally:
  shutil.rmtree(folder)
  for name,module in kept.items():
   if module is None:sys.modules.pop(name,None)
   else:sys.modules[name]=module
found=read_game(('M02',talk%'Yes'),('M02_stage',stage),('M02',talk%'No'),('empty_stage','Line Cast Effect'),('Settings','{"chat":[{"cast":"Mira Guard"}]}'))
assert found['diagnostics']['languageTables']==2
assert [t['original'] for t in found['texts']]==['Mira','The gate is open.','Mira','Yes','Mira','The gate is open.','Mira','No'],found['texts']
assert len({t['id'] for t in found['texts']})==8 and {t['sourceLanguage'] for t in found['texts']}=={'en'}
assert [t['original'] for t in read_game(('items','Name,Price\nOld sword,5'))['texts']]==['Old sword']
assert tables.shown_json_field('tips[2].text') and tables.shown_json_field('title.en') and not tables.shown_json_field('chat[0].cast')
print('pass=29 fail=0')

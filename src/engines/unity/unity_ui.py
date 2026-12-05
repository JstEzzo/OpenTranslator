"""Read serialized Unity UI text with verified MonoScript identities."""

import os
import sys
import tempfile

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../third-party/python')))

import UnityPy


class UIReader:
    def __init__(self, game_dir):
        self.game_dir = game_dir
        self.generator = None
        self.scripts = {}
        self.failures = []
        self.unsupported_scripts = set()
        self.generator_error = None

    def load(self, filename):
        with open(filename, 'rb') as source:
            env = UnityPy.Environment(path=os.path.dirname(filename))
            env.file = env.load_file(source.read(), name=filename)
        for external in env.file.externals:
            name = external.path.replace('\\', '/').split('/')[-1]
            dependency = os.path.join(os.path.dirname(filename), name)
            if os.path.isfile(dependency):
                with open(dependency, 'rb') as source:
                    env.load_file(source.read(), name=dependency)
        objects = list(env.file.objects.values())
        if objects and self.generator is None:
            try:
                from UnityPy.helpers.TypeTreeGenerator import TypeTreeGenerator
                from UnityPy.helpers.Tpk import get_typetree_node
                from UnityPy.helpers.TypeTreeNode import TypeTreeNode
                from UnityPy.helpers.UnityVersion import UnityVersion
                from UnityPy.enums import ClassIDType
                version = objects[0].assets_file.unity_version
                header = get_typetree_node(ClassIDType.MonoBehaviour, UnityVersion.from_str(version))

                class AlignedGenerator(TypeTreeGenerator):
                    def get_nodes_up(self, assembly, fullname):
                        node = super().get_nodes_up(assembly, fullname)
                        end = next(i for i, child in enumerate(node.m_Children)
                                   if child.m_Name == 'm_Name') + 1
                        return TypeTreeNode(
                            node.m_Level, node.m_Type, node.m_Name, node.m_ByteSize, node.m_Version,
                            list(header.m_Children) + list(node.m_Children[end:]), m_MetaFlag=node.m_MetaFlag)

                self.generator = AlignedGenerator(version)
                self.generator.load_local_game(self.game_dir)
            except (ImportError, ValueError, RuntimeError, OSError) as error:
                self.generator = False
                self.generator_error = str(error)
        if self.generator:
            env.typetree_generator = self.generator
        return env

    def identity(self, obj, tree, filename):
        pointer = tree.get('m_Script', {})
        file_id, path_id = pointer.get('m_FileID'), pointer.get('m_PathID')
        if not isinstance(file_id, int) or not isinstance(path_id, int):
            return None
        if file_id == 0:
            script_file = filename
        elif 0 < file_id <= len(obj.assets_file.externals):
            name = obj.assets_file.externals[file_id - 1].path.replace('\\', '/').split('/')[-1]
            script_file = os.path.join(os.path.dirname(filename), name)
        else:
            return None
        if script_file not in self.scripts:
            scripts = {}
            if os.path.isfile(script_file):
                with open(script_file, 'rb') as source:
                    script_env = UnityPy.load(source.read())
                for script in script_env.objects:
                    if script.type.name == 'MonoScript':
                        data = script.read()
                        scripts[script.path_id] = (data.m_Namespace, data.m_ClassName)
            self.scripts[script_file] = scripts
        return self.scripts[script_file].get(path_id)

    def entries(self, env, filename):
        from UnityPy.helpers.Tpk import get_typetree_node
        from UnityPy.helpers.UnityVersion import UnityVersion
        from UnityPy.enums import ClassIDType
        for obj in env.file.objects.values():
            if obj.type.name != 'MonoBehaviour':
                continue
            try:
                header = get_typetree_node(ClassIDType.MonoBehaviour, UnityVersion.from_str(obj.assets_file.unity_version))
                base = obj.read_typetree(nodes=header, check_read=False)
                identity = self.identity(obj, base, filename)
                if identity not in (('UnityEngine.UI', 'Text'), ('TMPro', 'TextMeshPro'),
                                    ('TMPro', 'TextMeshProUGUI')):
                    if identity and identity[0] not in ('UnityEngine.UI', 'TMPro'):
                        self.unsupported_scripts.add('.'.join(identity))
                    continue
                tree = obj.read_typetree()
                value = tree.get('m_Text')
                if isinstance(value, str) and value.strip() and any(c.isalpha() for c in value):
                    yield obj, tree
            except (ValueError, TypeError, IndexError, KeyError, FileNotFoundError, AssertionError) as error:
                self.failures.append({'file': os.path.basename(filename), 'pathId': obj.path_id, 'error': str(error)})
                continue

    def extract(self, filename, relative):
        env = self.load(filename)
        return [{
            'id': f'unity_ui_{relative}_{obj.path_id}', 'file': relative,
            'pathId': obj.path_id, 'field': 'm_Text', 'original': tree['m_Text'],
            'clean': tree['m_Text'], 'format': 'unity_ui', 'engine': 'unity'
        } for obj, tree in self.entries(env, filename)]

    def inject(self, filename, items):
        source_stat = os.stat(filename)
        env = self.load(filename)
        edits = {item['pathId']: item for item in items}
        if len(edits) != len(items):
            raise ValueError('Duplicate Unity UI object identifier')
        after = {}
        for obj, tree in self.entries(env, filename):
            if obj.path_id not in edits:
                continue
            item = edits[obj.path_id]
            if item['original'] != tree['m_Text']:
                raise ValueError('Unity UI source changed')
            value = item['translation']
            if not isinstance(value, str) or not value.strip() or '\0' in value:
                raise ValueError('Invalid Unity UI translation')
            original_bytes = obj.get_raw_data()
            obj.save_typetree(tree)
            if obj.get_raw_data() != original_bytes:
                raise ValueError('Unity UI serializer cannot preserve the original object')
            updated = dict(tree, m_Text=value)
            obj.save_typetree(updated)
            after[obj.path_id] = updated
        if len(after) != len(edits):
            raise ValueError('Unity UI object not found')
        fd, temporary = tempfile.mkstemp(prefix='.opent-ui-', suffix='.tmp', dir=os.path.dirname(filename))
        os.close(fd)
        try:
            with open(temporary, 'wb') as output:
                output.write(env.file.save())
            verified = self.load(temporary)
            seen = {}
            with open(filename, 'rb') as source:
                original_env = UnityPy.load(source.read())
            original_objects = {obj.path_id: obj for obj in original_env.objects}
            for obj in verified.file.objects.values():
                if obj.path_id in after:
                    tree = obj.read_typetree()
                    if tree != after[obj.path_id]:
                        raise ValueError('Unity UI serialized fields changed during save')
                    seen[obj.path_id] = True
                elif obj.path_id not in original_objects or obj.get_raw_data() != original_objects[obj.path_id].get_raw_data():
                    raise ValueError('Unrelated Unity object changed during save')
            if len(seen) != len(after) or len(original_objects) != len(verified.file.objects):
                raise ValueError('Unity UI saved object count changed')
            current = os.stat(filename)
            if (current.st_size, current.st_mtime_ns) != (source_stat.st_size, source_stat.st_mtime_ns):
                raise ValueError('Unity asset changed during application')
            os.replace(temporary, filename)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
        return len(after)

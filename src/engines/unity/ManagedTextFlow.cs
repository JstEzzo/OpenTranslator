using System;
using System.Collections.Generic;
using System.Linq;
using Mono.Cecil;
using Mono.Cecil.Cil;

public static class ManagedTextFlow
{
    // Audit 2026-12-22: string fields are followed like literals. In the source
    // sets a literal is its instruction index, a parameter is negative and a
    // field is FieldBase + its number.
    private const int FieldBase = 1 << 24;
    private static readonly List<string> fieldNames = new List<string>();
    private static readonly Dictionary<string, int> fieldIds = new Dictionary<string, int>();
    private static readonly HashSet<int> shownFields = new HashSet<int>();
    private static readonly HashSet<int> usedFields = new HashSet<int>();
    private static readonly HashSet<int> keyFields = new HashSet<int>();
    private static readonly HashSet<KeyValuePair<int, int>> copies = new HashSet<KeyValuePair<int, int>>();

    private static int FieldId(FieldReference field)
    {
        string name = field.DeclaringType.GetElementType().FullName + "::" + field.Name;
        int id;
        if (!fieldIds.TryGetValue(name, out id))
        {
            id = FieldBase + fieldNames.Count;
            fieldIds[name] = id;
            fieldNames.Add(name);
        }
        return id;
    }

    private static IEnumerable<int> Fields(IEnumerable<int> sources)
    {
        return sources.Where(source => source >= FieldBase);
    }

    private static void Used(IEnumerable<HashSet<int>> values)
    {
        foreach (var value in values) usedFields.UnionWith(Fields(value));
    }

    /// Fields ("Class::field") the code only shows: sent to a text component,
    /// directly or through another field, and never compared, looked up,
    /// returned or passed to code that does something else with them.
    public static string[] ShownFields(AssemblyDefinition assembly)
    {
        Find(assembly);
        for (bool changed = true; changed;)
        {
            changed = false;
            foreach (var copy in copies)
                if (shownFields.Contains(copy.Value)) changed |= shownFields.Add(copy.Key);
        }
        // A copy that is never shown (save data, a registry) may be a key.
        for (bool changed = true; changed;)
        {
            changed = false;
            foreach (var copy in copies)
                if (usedFields.Contains(copy.Value) || !shownFields.Contains(copy.Value)) changed |= usedFields.Add(copy.Key);
        }
        return Names(assembly, shownFields.Except(usedFields));
    }

    /// Fields the code compares with a fixed text or hands to code outside the
    /// game's assembly (save files, dictionaries): translating one loses saves.
    public static string[] KeyFields(AssemblyDefinition assembly)
    {
        Find(assembly);
        for (bool changed = true; changed;)
        {
            changed = false;
            foreach (var copy in copies)
                if (keyFields.Contains(copy.Value)) changed |= keyFields.Add(copy.Key);
        }
        return Names(assembly, keyFields);
    }

    private static string[] Names(AssemblyDefinition assembly, IEnumerable<int> ids)
    {
        var names = new HashSet<string>(ids.Select(id => fieldNames[id - FieldBase]));
        var result = new HashSet<string>();
        foreach (var type in assembly.Modules.SelectMany(module => Types(module.Types)))
        {
            // A derived class serializes the fields of its base classes.
            var owner = type;
            while (owner != null)
            {
                foreach (var field in owner.Fields)
                    if (names.Contains(owner.FullName + "::" + field.Name)) result.Add(type.Name + "::" + field.Name);
                var parent = owner.BaseType == null ? null : owner.BaseType.GetElementType().FullName;
                owner = parent == null ? null : assembly.MainModule.GetType(parent);
            }
        }
        return result.OrderBy(name => name, StringComparer.Ordinal).ToArray();
    }

    public static IEnumerable<TypeDefinition> Types(IEnumerable<TypeDefinition> roots)
    {
        foreach (var type in roots)
        {
            yield return type;
            foreach (var nested in Types(type.NestedTypes)) yield return nested;
        }
    }

    public static Dictionary<string, HashSet<int>> Find(AssemblyDefinition assembly)
    {
        var methods = assembly.Modules.SelectMany(module => Types(module.Types))
            .SelectMany(type => type.Methods).Where(method => method.HasBody).ToArray();
        var inputs = methods.ToDictionary(method => method.FullName, method => new HashSet<int>());
        var result = new Dictionary<string, HashSet<int>>();
        for (int pass = 0; pass < 8; pass++)
        {
            bool changed = false;
            shownFields.Clear(); usedFields.Clear(); keyFields.Clear(); copies.Clear();
            foreach (var method in methods)
            {
                var sources = Scan(method, inputs);
                result[method.FullName] = new HashSet<int>(sources.Where(source => source >= 0 && source < FieldBase));
                shownFields.UnionWith(Fields(sources));
                foreach (int source in sources.Where(source => source < 0))
                {
                    int slot = -source - 1 - (method.HasThis ? 1 : 0);
                    if (slot >= 0 && slot < method.Parameters.Count &&
                        method.Parameters[slot].ParameterType.FullName == "System.String")
                        changed |= inputs[method.FullName].Add(slot);
                }
            }
            if (!changed) break;
        }
        return result;
    }

    private static HashSet<int> Pop(List<HashSet<int>> stack)
    {
        if (stack.Count == 0) return new HashSet<int>();
        var value = stack[stack.Count - 1];
        stack.RemoveAt(stack.Count - 1);
        return value;
    }

    private static HashSet<int> Scan(MethodDefinition method, Dictionary<string, HashSet<int>> inputs)
    {
        var stack = new List<HashSet<int>>();
        var locals = new Dictionary<int, HashSet<int>>();
        var visible = new HashSet<int>();
        var unsafeSources = new HashSet<int>();
        var branchTargets = new HashSet<Instruction>();
        foreach (var instruction in method.Body.Instructions)
        {
            var target = instruction.Operand as Instruction;
            if (target != null) branchTargets.Add(target);
            var targets = instruction.Operand as Instruction[];
            if (targets != null) foreach (var item in targets) branchTargets.Add(item);
        }
        for (int index = 0; index < method.Body.Instructions.Count; index++)
        {
            var instruction = method.Body.Instructions[index];
            var code = instruction.OpCode.Code;
            // Past this point the values are no longer followed: a field still
            // held may be compared later, so it does not count as only shown.
            if (branchTargets.Contains(instruction)) { Used(stack); Used(locals.Values); stack.Clear(); locals.Clear(); }
            if ((code == Code.Ldfld || code == Code.Ldsfld) &&
                ((FieldReference)instruction.Operand).FieldType.FullName == "System.String")
            {
                if (code == Code.Ldfld) Pop(stack);
                stack.Add(new HashSet<int> { FieldId((FieldReference)instruction.Operand) });
                continue;
            }
            if (code == Code.Ldflda || code == Code.Ldsflda)
            {
                // By reference: whoever receives it can do anything.
                usedFields.Add(FieldId((FieldReference)instruction.Operand));
            }
            if (code == Code.Ldstr) { stack.Add(new HashSet<int> { index }); continue; }
            if (code == Code.Dup)
            {
                var value = Pop(stack);
                stack.Add(value);
                stack.Add(new HashSet<int>(value));
                continue;
            }
            int slot = -1;
            if (code >= Code.Ldarg_0 && code <= Code.Ldarg_3) slot = code - Code.Ldarg_0;
            else if (code == Code.Ldarg || code == Code.Ldarg_S)
                slot = ((ParameterDefinition)instruction.Operand).Index + (method.HasThis ? 1 : 0);
            if (slot >= 0)
            {
                stack.Add(new HashSet<int> { -slot - 1 });
                continue;
            }
            if (code >= Code.Ldloc_0 && code <= Code.Ldloc_3) slot = code - Code.Ldloc_0;
            else if (code == Code.Ldloc || code == Code.Ldloc_S) slot = ((VariableDefinition)instruction.Operand).Index;
            if (slot >= 0)
            {
                stack.Add(locals.ContainsKey(slot) ? new HashSet<int>(locals[slot]) : new HashSet<int>());
                continue;
            }
            if (code >= Code.Stloc_0 && code <= Code.Stloc_3) slot = code - Code.Stloc_0;
            else if (code == Code.Stloc || code == Code.Stloc_S) slot = ((VariableDefinition)instruction.Operand).Index;
            if (slot >= 0) { locals[slot] = Pop(stack); continue; }
            if (code == Code.Stfld || code == Code.Stsfld)
            {
                var stored = Pop(stack);
                foreach (int source in Fields(stored))
                    copies.Add(new KeyValuePair<int, int>(source, FieldId((FieldReference)instruction.Operand)));
                unsafeSources.UnionWith(stored.Where(source => source < FieldBase));
                if (code == Code.Stfld) Pop(stack);
                continue;
            }
            if (code == Code.Call || code == Code.Callvirt || code == Code.Newobj)
            {
                var call = instruction.Operand as MethodReference;
                if (call == null) { Used(stack); Used(locals.Values); stack.Clear(); locals.Clear(); continue; }
                var arguments = new HashSet<int>[call.Parameters.Count];
                for (int i = arguments.Length - 1; i >= 0; i--) arguments[i] = Pop(stack);
                var receiver = call.HasThis && code != Code.Newobj ? Pop(stack) : new HashSet<int>();
                string owner = call.DeclaringType.FullName;
                // Asking whether a text is empty, or logging it, is not a key.
                bool harmless = owner == "UnityEngine.Debug" || (owner == "System.String" &&
                    (call.Name == "IsNullOrEmpty" || call.Name == "IsNullOrWhiteSpace" || call.Name == "get_Length"));
                bool derives = owner == "System.String" && call.ReturnType.FullName == "System.String";
                if (!harmless && !derives) usedFields.UnionWith(Fields(receiver));
                bool textComponent = owner == "UnityEngine.UI.Text" || owner == "TMPro.TMP_Text" ||
                    owner == "TMPro.TextMeshPro" || owner == "TMPro.TextMeshProUGUI";
                bool sink = textComponent && (call.Name == "set_text" || call.Name == "SetText");
                bool compares = owner == "System.String" && (call.Name == "op_Equality" || call.Name == "op_Inequality" ||
                    call.Name == "Equals" || call.Name == "Contains" || call.Name == "StartsWith" || call.Name == "EndsWith");
                bool outside = !textComponent && owner != "System.String" && owner != "UnityEngine.Debug" &&
                    !(call.DeclaringType.GetElementType().Scope is ModuleDefinition);
                var operands = arguments.Concat(new[] { receiver }).ToArray();
                if (outside || (compares && operands.Any(value => value.Any(source => source >= 0 && source < FieldBase))))
                    foreach (var value in operands) keyFields.UnionWith(Fields(value));
                var targets = inputs.ContainsKey(call.FullName) ? inputs[call.FullName] : new HashSet<int>();
                bool concat = owner == "System.String" && call.Name == "Concat";
                for (int i = 0; i < arguments.Length; i++)
                {
                    if (call.Parameters[i].ParameterType.FullName == "System.String" && (sink || targets.Contains(i)))
                        visible.UnionWith(arguments[i]);
                    else if (!concat)
                    {
                        unsafeSources.UnionWith(arguments[i].Where(source => source < FieldBase));
                        if (!harmless && !derives) usedFields.UnionWith(Fields(arguments[i]));
                    }
                }
                if (code == Code.Newobj || call.ReturnType.FullName != "System.Void")
                {
                    var output = new HashSet<int>();
                    if (concat)
                        foreach (var argument in arguments) output.UnionWith(argument);
                    else if (derives)
                        foreach (var argument in arguments.Concat(new[] { receiver })) output.UnionWith(Fields(argument));
                    stack.Add(output);
                }
                continue;
            }
            string pop = instruction.OpCode.StackBehaviourPop.ToString();
            string push = instruction.OpCode.StackBehaviourPush.ToString();
            if (pop == "Varpop" || push == "Varpush")
            {
                Used(stack);
                stack.Clear();
                locals.Clear();
                continue;
            }
            if (pop != "Pop0") for (int i = 0; i < pop.Split('_').Length; i++)
            {
                var consumed = Pop(stack);
                if (code != Code.Pop && code != Code.Brtrue && code != Code.Brtrue_S && code != Code.Brfalse && code != Code.Brfalse_S)
                    usedFields.UnionWith(Fields(consumed));
            }
            if (push != "Push0")
                for (int i = 0; i < push.Split('_').Length; i++) stack.Add(new HashSet<int>());
            if (instruction.OpCode.FlowControl == FlowControl.Branch ||
                instruction.OpCode.FlowControl == FlowControl.Cond_Branch ||
                instruction.OpCode.FlowControl == FlowControl.Return ||
                instruction.OpCode.FlowControl == FlowControl.Throw)
            {
                Used(stack);
                if (instruction.OpCode.FlowControl != FlowControl.Return && instruction.OpCode.FlowControl != FlowControl.Throw)
                    Used(locals.Values);
                stack.Clear();
                locals.Clear();
            }
        }
        visible.ExceptWith(unsafeSources);
        return visible;
    }
}

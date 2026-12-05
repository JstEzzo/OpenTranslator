using System;
using System.Collections.Generic;
using System.Linq;
using Mono.Cecil;
using Mono.Cecil.Cil;

public static class ManagedTextFlow
{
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
            foreach (var method in methods)
            {
                var sources = Scan(method, inputs);
                result[method.FullName] = new HashSet<int>(sources.Where(source => source >= 0));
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
            if (branchTargets.Contains(instruction)) { stack.Clear(); locals.Clear(); }
            var code = instruction.OpCode.Code;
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
                unsafeSources.UnionWith(Pop(stack));
                if (code == Code.Stfld) Pop(stack);
                continue;
            }
            if (code == Code.Call || code == Code.Callvirt || code == Code.Newobj)
            {
                var call = instruction.Operand as MethodReference;
                if (call == null) { stack.Clear(); locals.Clear(); continue; }
                var arguments = new HashSet<int>[call.Parameters.Count];
                for (int i = arguments.Length - 1; i >= 0; i--) arguments[i] = Pop(stack);
                if (call.HasThis && code != Code.Newobj) Pop(stack);
                string owner = call.DeclaringType.FullName;
                bool textComponent = owner == "UnityEngine.UI.Text" || owner == "TMPro.TMP_Text" ||
                    owner == "TMPro.TextMeshPro" || owner == "TMPro.TextMeshProUGUI";
                bool sink = textComponent && (call.Name == "set_text" || call.Name == "SetText");
                var targets = inputs.ContainsKey(call.FullName) ? inputs[call.FullName] : new HashSet<int>();
                bool concat = owner == "System.String" && call.Name == "Concat";
                for (int i = 0; i < arguments.Length; i++)
                {
                    if (call.Parameters[i].ParameterType.FullName == "System.String" && (sink || targets.Contains(i)))
                        visible.UnionWith(arguments[i]);
                    else if (!concat) unsafeSources.UnionWith(arguments[i]);
                }
                if (code == Code.Newobj || call.ReturnType.FullName != "System.Void")
                {
                    var output = new HashSet<int>();
                    if (concat)
                        foreach (var argument in arguments) output.UnionWith(argument);
                    stack.Add(output);
                }
                continue;
            }
            string pop = instruction.OpCode.StackBehaviourPop.ToString();
            string push = instruction.OpCode.StackBehaviourPush.ToString();
            if (pop == "Varpop" || push == "Varpush")
            {
                stack.Clear();
                locals.Clear();
                continue;
            }
            if (pop != "Pop0") for (int i = 0; i < pop.Split('_').Length; i++) Pop(stack);
            if (push != "Push0")
                for (int i = 0; i < push.Split('_').Length; i++) stack.Add(new HashSet<int>());
            if (instruction.OpCode.FlowControl == FlowControl.Branch ||
                instruction.OpCode.FlowControl == FlowControl.Cond_Branch ||
                instruction.OpCode.FlowControl == FlowControl.Return ||
                instruction.OpCode.FlowControl == FlowControl.Throw)
            {
                stack.Clear();
                locals.Clear();
            }
        }
        visible.ExceptWith(unsafeSources);
        return visible;
    }
}

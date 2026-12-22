// Audit 2026-12-19: holding Ctrl makes the player character walk faster in
// Unity Mono games. The game's own movement call goes through one of the
// methods below (see src/engines/unity/speed_patch.ps1). Only the distance of
// the step changes: the game's clock and the other characters do not.
// Ctrl and + / - change the speed; it is kept in OpenTranslatorSpeed.txt.
// C# 5 only: compiled with the csc.exe of Windows against the game's own DLLs.
using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;

public static class OpenTranslatorSpeed
{
    public const float Min = 1f, Max = 4f, Step = 0.5f;
    const int Ctrl = 0x11;
    static readonly int[] Faster = { 0xBB, 0x6B }, Slower = { 0xBD, 0x6D };

    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);

    // Tests replace these two.
    public static Func<int, bool> Pressed = WindowsKey;
    public static string File_ = null;

    static float speed;
    static bool loaded, held;

    static bool WindowsKey(int key) { return Application.isFocused && GetAsyncKeyState(key) < 0; }

    static bool Any(int[] keys) { foreach (int key in keys) if (Pressed(key)) return true; return false; }

    static string SettingsFile()
    {
        return File_ ?? Path.Combine(Path.GetDirectoryName(typeof(OpenTranslatorSpeed).Assembly.Location), "OpenTranslatorSpeed.txt");
    }

    static float Limit(float value) { return value < Min ? Min : value > Max ? Max : value; }

    static void Load()
    {
        loaded = true;
        speed = 2f;
        float value;
        try { if (float.TryParse(File.ReadAllText(SettingsFile()).Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out value)) speed = Limit(value); }
        catch (Exception) { }
    }

    // A problem here must never stop the character: the normal speed is used.
    public static float Factor()
    {
        try
        {
            if (!Pressed(Ctrl)) { held = false; return 1f; }
            if (!loaded) Load();
            bool up = Any(Faster), down = Any(Slower);
            if ((up || down) && !held)
            {
                speed = Limit(speed + (up ? Step : -Step));
                try { File.WriteAllText(SettingsFile(), speed.ToString(CultureInfo.InvariantCulture)); } catch (Exception) { }
            }
            held = up || down;
            return speed;
        }
        catch (Exception) { return 1f; }
    }

#if OT_2D
    public static void MovePosition(Rigidbody2D body, Vector2 target)
    {
        float factor = Factor();
        if (factor != 1f)
        {
            Vector2 from = body.position;
            target = new Vector2(from.x + (target.x - from.x) * factor, from.y + (target.y - from.y) * factor);
        }
        body.MovePosition(target);
    }
#endif
#if OT_3D
    // Height (jumps and falls) keeps the game's own speed.
    public static void MovePosition(Rigidbody body, Vector3 target)
    {
        float factor = Factor();
        if (factor != 1f)
        {
            Vector3 from = body.position;
            target = new Vector3(from.x + (target.x - from.x) * factor, target.y, from.z + (target.z - from.z) * factor);
        }
        body.MovePosition(target);
    }

    public static CollisionFlags Move(CharacterController body, Vector3 motion)
    {
        float factor = Factor();
        return body.Move(factor == 1f ? motion : new Vector3(motion.x * factor, motion.y, motion.z * factor));
    }
#endif
}

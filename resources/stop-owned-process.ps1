param(
    [Parameter(Mandatory = $true)][int]$ProcessId,
    [Parameter(Mandatory = $true)][long]$StartTicks
)
$ErrorActionPreference = 'Stop'
$expectedImage = $env:OPENT_OWNED_IMAGE
if ($ProcessId -le 0 -or $StartTicks -le 0 -or !$expectedImage) { exit 3 }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class OwnedProcessHandle {
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetProcessTimes(IntPtr handle, out long created, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool QueryFullProcessImageName(IntPtr handle, uint flags, StringBuilder name, ref int length);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool TerminateProcess(IntPtr handle, uint code);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);

    public static int Stop(int pid, long startTicks, string image) {
        // Query, termination and confirmation all use the same kernel object.
        IntPtr handle = OpenProcess(0x00101001, false, pid);
        if (handle == IntPtr.Zero) {
            int error = Marshal.GetLastWin32Error();
            return error == 87 ? 2 : Fail("OpenProcess", error);
        }
        try {
            long created, exited, kernel, user;
            if (!GetProcessTimes(handle, out created, out exited, out kernel, out user))
                return Fail("GetProcessTimes", Marshal.GetLastWin32Error());
            if (DateTime.FromFileTimeUtc(created).Ticks != startTicks) return 3;
            int length = 32768;
            var name = new StringBuilder(length);
            if (!QueryFullProcessImageName(handle, 0, name, ref length))
                return Fail("QueryFullProcessImageName", Marshal.GetLastWin32Error());
            if (!String.Equals(name.ToString(), image, StringComparison.OrdinalIgnoreCase)) return 3;
            if (WaitForSingleObject(handle, 0) == 0) return 2;
            if (!TerminateProcess(handle, 1)) {
                int error = Marshal.GetLastWin32Error();
                if (WaitForSingleObject(handle, 0) == 0) return 2;
                return Fail("TerminateProcess", error);
            }
            uint wait = WaitForSingleObject(handle, 3000);
            if (wait != 0) return Fail("WaitForSingleObject", (int)wait);
            return 0;
        } finally {
            CloseHandle(handle);
        }
    }

    private static int Fail(string operation, int error) {
        Console.Error.WriteLine(operation + " failed (" + error + ")");
        return 4;
    }
}
'@

exit ([OwnedProcessHandle]::Stop($ProcessId, $StartTicks, $expectedImage))

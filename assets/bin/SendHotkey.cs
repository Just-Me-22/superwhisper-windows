using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

class SendHotkey
{
    const uint KEYEVENTF_KEYUP = 0x0002;

    [DllImport("user32.dll")]
    static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, IntPtr dwExtraInfo);

    static int Main(string[] args)
    {
        if (args.Length < 1)
        {
            Console.WriteLine("USAGE");
            return 1;
        }

        int keyStart = 0;
        if (args.Length >= 3 && args[0] == "--process")
        {
            string processName = args[1];
            if (processName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
            {
                processName = processName.Substring(0, processName.Length - 4);
            }

            try
            {
                if (Process.GetProcessesByName(processName).Length == 0)
                {
                    Console.WriteLine("NOT_RUNNING");
                    return 3;
                }
            }
            catch
            {
                Console.WriteLine("CHECK_FAILED");
                return 4;
            }

            keyStart = 2;
        }

        if (keyStart >= args.Length)
        {
            Console.WriteLine("USAGE");
            return 1;
        }

        byte[] keys = new byte[args.Length - keyStart];
        for (int i = keyStart; i < args.Length; i++)
        {
            byte vk;
            if (!byte.TryParse(args[i], out vk))
            {
                Console.WriteLine("BAD_VK");
                return 2;
            }
            keys[i - keyStart] = vk;
        }

        for (int i = 0; i < keys.Length; i++)
        {
            keybd_event(keys[i], 0, 0, IntPtr.Zero);
        }

        Thread.Sleep(25);

        for (int i = keys.Length - 1; i >= 0; i--)
        {
            keybd_event(keys[i], 0, KEYEVENTF_KEYUP, IntPtr.Zero);
        }

        Console.WriteLine("OK");
        return 0;
    }
}

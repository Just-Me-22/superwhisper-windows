using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;

class SwitchMode
{
    [DllImport("user32.dll")]
    static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, IntPtr dwExtraInfo);

    [DllImport("user32.dll", SetLastError = true)]
    static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("USAGE: SwitchMode.exe <modeName> <vkCode>");
            return;
        }

        string targetName = args[0];
        byte vk;
        if (!byte.TryParse(args[1], out vk))
        {
            Console.WriteLine("BAD_VK");
            return;
        }

        // Open the mode selector overlay
        keybd_event(vk, 0, 0, IntPtr.Zero);
        Thread.Sleep(80);
        keybd_event(vk, 0, 2, IntPtr.Zero);

        // Find the Superwhisper main window, then scan its subtree for buttons
        AutomationElement swWindow = FindSuperwhisperWindow();
        AutomationElement searchRoot = swWindow ?? AutomationElement.RootElement;

        AutomationElement found = null;
        Condition buttonCond = new PropertyCondition(
            AutomationElement.ControlTypeProperty, ControlType.Button);
        DateTime deadline = DateTime.Now.AddMilliseconds(2000);

        while (DateTime.Now < deadline)
        {
            var buttons = searchRoot.FindAll(TreeScope.Descendants, buttonCond);
            foreach (AutomationElement btn in buttons)
            {
                try
                {
                    string name = btn.Current.Name;
                    if (!string.IsNullOrEmpty(name) && name.StartsWith(targetName))
                    {
                        found = btn;
                        break;
                    }
                }
                catch { }
            }
            if (found != null) break;
            Thread.Sleep(80);
        }

        if (found != null)
        {
            try
            {
                InvokePattern invoke = (InvokePattern)found.GetCurrentPattern(InvokePattern.Pattern);
                invoke.Invoke();
                Console.WriteLine("OK");
                return;
            }
            catch (Exception ex)
            {
                Console.WriteLine("CLICK_FAIL " + ex.Message);
                return;
            }
        }

        // Close the overlay on failure
        keybd_event(0x1B, 0, 0, IntPtr.Zero);
        Thread.Sleep(40);
        keybd_event(0x1B, 0, 2, IntPtr.Zero);
        Console.WriteLine("NOT_FOUND");
    }

    static AutomationElement FindSuperwhisperWindow()
    {
        // Try by window title first
        IntPtr hwnd = FindWindow(null, "Superwhisper");
        if (hwnd == IntPtr.Zero)
        {
            // Try to find any window with "Superwhisper" in title
            var root = AutomationElement.RootElement;
            var cond = new PropertyCondition(
                AutomationElement.NameProperty, "Superwhisper",
                PropertyConditionFlags.IgnoreCase);
            try
            {
                return root.FindFirst(TreeScope.Children, cond);
            }
            catch { }
            return null;
        }
        try
        {
            return AutomationElement.FromHandle(hwnd);
        }
        catch { return null; }
    }
}

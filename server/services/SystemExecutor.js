
import { exec } from 'child_process';
import { promisify } from 'util';

const run = promisify(exec);

// Common app name → Windows executable mapping
const APP_MAP = {
    // Microsoft Office
    'word':         'start "" "winword"',
    'excel':        'start "" "excel"',
    'powerpoint':   'start "" "powerpnt"',
    'ppt':          'start "" "powerpnt"',
    'outlook':      'start "" "outlook"',
    'onenote':      'start "" "onenote"',
    'access':       'start "" "msaccess"',

    // Browsers
    'chrome':       'start "" "chrome"',
    'firefox':      'start "" "firefox"',
    'edge':         'start "" "msedge"',
    'brave':        'start "" "brave"',

    // System Tools
    'notepad':      'start "" "notepad"',
    'calculator':   'start "" "calc"',
    'calc':         'start "" "calc"',
    'paint':        'start "" "mspaint"',
    'explorer':     'start "" "explorer"',
    'file explorer':'start "" "explorer"',
    'files':        'start "" "explorer"',
    'terminal':     'start "" "wt"',
    'cmd':          'start "" "cmd"',
    'powershell':   'start "" "powershell"',
    'task manager':  'start "" "taskmgr"',
    'settings':     'start "" "ms-settings:"',
    'control panel': 'start "" "control"',
    'snipping tool': 'start "" "snippingtool"',

    // Media & Entertainment
    'spotify':      'start "" "spotify"',
    'vlc':          'start "" "vlc"',
    'discord':      'start "" "discord"',
    'telegram':     'start "" "telegram"',
    'whatsapp':     'start "" "whatsapp"',
    'steam':        'start "" "steam"',

    // Dev Tools
    'vscode':       'start "" "code"',
    'vs code':      'start "" "code"',
    'visual studio code': 'start "" "code"',
    'git bash':     'start "" "git-bash"',
};

class SystemExecutor {

    // Open any app — tries known map first, then Windows search
    static async openApp(appName) {
        const name = appName.toLowerCase().trim();
        const cmd = APP_MAP[name];

        if (cmd) {
            await run(cmd, { shell: 'cmd.exe' });
            return true;
        }

        // Fallback: Try starting it directly (works for many installed apps)
        try {
            await run(`start "" "${name}"`, { shell: 'cmd.exe' });
            return true;
        } catch {
            // Final fallback: search Start Menu shortcuts
            try {
                await run(
                    `powershell -Command "$s = Get-ChildItem 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu' -Recurse -Filter '*${name}*.lnk' | Select-Object -First 1; if($s){ Start-Process $s.FullName } else { $s2 = Get-ChildItem '$env:APPDATA\\Microsoft\\Windows\\Start Menu' -Recurse -Filter '*${name}*.lnk' | Select-Object -First 1; if($s2){ Start-Process $s2.FullName } else { throw 'Not found' } }"`,
                    { shell: 'cmd.exe' }
                );
                return true;
            } catch {
                return false;
            }
        }
    }

    // Spotify: play/pause/next/prev using Windows media keys
    static async spotifyControl(action) {
        const keyMap = {
            'play_pause': '0xB3',
            'next':       '0xB0',
            'previous':   '0xB1',
            'stop':       '0xB2',
            'volume_up':  '0xAF',
            'volume_down':'0xAE',
            'mute':       '0xAD',
        };

        const key = keyMap[action];
        if (!key) return false;

        // Send media key via PowerShell
        const ps = `
Add-Type -TypeDefinition '
using System;
using System.Runtime.InteropServices;
public class MediaKey {
    [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    public static void Press(byte key) {
        keybd_event(key, 0, 0, UIntPtr.Zero);
        keybd_event(key, 0, 2, UIntPtr.Zero);
    }
}
' -Language CSharp -ErrorAction SilentlyContinue;
[MediaKey]::Press(${key})
`;
        await run(`powershell -Command "${ps.replace(/\n/g, ' ')}"`, { shell: 'cmd.exe' });
        return true;
    }

    // Spotify: play a specific song — opens Spotify search URI + auto-plays
    static async spotifyPlay(query) {
        // First make sure Spotify is running
        try {
            await run('start "" "spotify"', { shell: 'cmd.exe' });
        } catch { /* might already be running */ }

        // Wait for Spotify to be ready
        await new Promise(r => setTimeout(r, 2000));

        // Open search URI
        const uri = `spotify:search:${encodeURIComponent(query)}`;
        await run(`start "" "${uri}"`, { shell: 'cmd.exe' });

        // Wait for search to load, then hit Enter + Play
        await new Promise(r => setTimeout(r, 2000));

        // Send Enter key to select first result, then play
        try {
            await run(`powershell -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')"`, { shell: 'cmd.exe' });
            await new Promise(r => setTimeout(r, 500));
            await SystemExecutor.spotifyControl('play_pause');
        } catch { /* best effort */ }

        return true;
    }

    // Close an app
    static async closeApp(appName) {
        const name = appName.toLowerCase().trim();
        try {
            await run(`taskkill /IM "${name}.exe" /F`, { shell: 'cmd.exe' });
            return true;
        } catch {
            // Try partial match
            try {
                await run(
                    `powershell -Command "Get-Process | Where-Object { $_.ProcessName -like '*${name}*' } | Stop-Process -Force"`,
                    { shell: 'cmd.exe' }
                );
                return true;
            } catch { return false; }
        }
    }
    // Browser: Navigate / Open Tab
    static async openUrl(url) {
        // Ensure url has protocol
        const fullUrl = url.startsWith('http') ? url : `https://${url}`;
        try {
            await run(`start "" "${fullUrl}"`, { shell: 'cmd.exe' });
            return true;
        } catch { return false; }
    }

    // Browser: Close Tab (simulate Ctrl+W)
    static async closeTab() {
        const ps = `
Add-Type -AssemblyName System.Windows.Forms;
[System.Windows.Forms.SendKeys]::SendWait('^{w}');
`;
        try {
            await run(`powershell -Command "${ps.replace(/\n/g, ' ')}"`, { shell: 'cmd.exe' });
            return true;
        } catch { return false; }
    }

    // System execution (Raw command)
    static async runCommand(command) {
        try {
            const { stdout, stderr } = await run(command, { shell: 'powershell.exe', timeout: 15000 });
            return stdout || stderr || "Command executed successfully with no output.";
        } catch (e) {
            return `Execution error: ${e.message}`;
        }
    }
}

export default SystemExecutor;

// A Windows toast from the daemon, for news no live session took (Rule_Gate_102 v9: a run stalled or died while no Claude Code
// session of its repo was open). The text goes through environment variables, never through the command line, so no quote or
// sign in a label can break the script. Other platforms: nothing (the event still waits for the next session).
import { spawn } from "node:child_process";

const SCRIPT = [
  "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null",
  "$t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
  "$x = $t.GetElementsByTagName('text')",
  "$x.Item(0).AppendChild($t.CreateTextNode($env:ZEMORY_TOAST_TITLE)) > $null",
  "$x.Item(1).AppendChild($t.CreateTextNode($env:ZEMORY_TOAST_BODY)) > $null",
  "$id = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
  "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show([Windows.UI.Notifications.ToastNotification]::new($t))",
].join("; ");

/** Show one toast; returns false where toasts are not supported. Never throws. */
export function toast(title: string, body: string): boolean {
  if (process.platform !== "win32") return false;
  try {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", SCRIPT], {
      env: { ...process.env, ZEMORY_TOAST_TITLE: title.slice(0, 120), ZEMORY_TOAST_BODY: body.slice(0, 400) },
      windowsHide: true,
      stdio: "ignore",
      detached: true,
    });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

# Code to reuse when editing a `.pbip`

Every piece below has really run on `reports/ABC_IncomeStatement`. The path changes with the report.

## Load a whole page + ABSOLUTE coordinates

```python
import json, glob, os
P = 'reports/<Name>/<Name>.Report/definition/pages/<pageId>/'
V = {os.path.basename(os.path.dirname(f)): json.load(open(f, encoding='utf-8'))
     for f in glob.glob(P + 'visuals/*/visual.json')}

def chain(x):                       # chain parent -> child, itself included
    j = V[x]; p = j.get('parentGroupName')
    return ([] if p not in V else chain(p)) + [x]

def abspos(x):                      # position is RELATIVE, it has to be summed
    c = chain(x)
    return (sum(V[a]['position'].get('x', 0) for a in c),
            sum(V[a]['position'].get('y', 0) for a in c))

def hidden(x):                      # really hidden = itself or any parent is hidden
    return any(V[a].get('isHidden', False) for a in chain(x))

def kids(g):   return [k for k, j in V.items() if j.get('parentGroupName') == g]
def leaves(g):
    out = []
    for k in kids(g): out += leaves(k) if 'visualGroup' in V[k] else [k]
    return out

def name(x):                        # the display name a person gave the visual
    try: return V[x]['visual']['visualContainerObjects']['title'][0]['properties']['text']['expr']['Literal']['Value'].strip("'")
    except Exception: return V[x].get('visualGroup', {}).get('displayName', '')
```

## Write a file — always UTF-8, line ending LF

```python
import io, json
io.open(f, 'w', encoding='utf-8', newline='\n').write(
    json.dumps(j, ensure_ascii=False, indent=2) + '\n')
```

⚠ No `print()` of a Windows path inside the loop that writes files — an `IndexError` while splitting
the string cuts the loop and leaves **half of the files changed**.

## Build a COMPLETE bookmark (every visual + every group)

```python
LEAVES = [k for k, j in V.items() if 'visualGroup' not in j]
GROUPS = [k for k, j in V.items() if 'visualGroup' in j]

vc = {}
for k in LEAVES:
    e = {"singleVisual": {"visualType": V[k]['visual'].get('visualType', 'shape'), "objects": {}}}
    if want_hidden(k): e['singleVisual']['display'] = {"mode": "hidden"}
    vc[k] = e

def build(g):
    n = {"isHidden": bool(want_group_hidden(g))}
    ch = {k: build(k) for k in kids(g) if 'visualGroup' in V[k]}
    if ch: n['children'] = ch
    return n

roots = [g for g in GROUPS if V[g].get('parentGroupName') not in V]
sec = {"visualContainers": vc, "visualContainerGroups": {g: build(g) for g in roots}}
```

To limit it to an area add `options = {"targetVisualNames": [<id...>], "suppressData": True}` and put only
those ids into `sec`.

**Check:** `len(visualContainers) == len(LEAVES)` and every group is present.

## Pattern of a button that can be pressed

```python
{"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.10.0/schema.json",
 "name": "<20 hex characters>",
 "position": {"x": 0, "y": 0, "z": 3000, "height": 25, "width": 160, "tabOrder": 18000},
 "visual": {
   "visualType": "image",
   "objects": {"general": [{"properties": {"imageUrl": {"expr": {"ResourcePackageItem": {
       "PackageName": "RegisteredResources", "PackageType": 1, "ItemName": "<file>.png"}}}}}]},
   "visualContainerObjects": {
     "visualLink": [{"properties": {
        "show": {"expr": {"Literal": {"Value": "true"}}},
        "type": {"expr": {"Literal": {"Value": "'Bookmark'"}}},
        "bookmark": {"expr": {"Literal": {"Value": "'<bookmarkId>'"}}},
        "tooltip": {"expr": {"Literal": {"Value": "'<text shown on hover>'"}}}}}],
     "title": [{"properties": {"text": {"expr": {"Literal": {"Value": "'<object name>'"}}}}}]},
   "drillFilterOtherVisuals": True},
 "parentGroupName": "<groupId>"}
```

To turn it into page navigation: `type = 'PageNavigation'` + `navigationSection = '<pageId>'`.

## Close / open Power BI Desktop

```powershell
# close only the instance that has this file open (its command line holds <Name>.pbip), never another repo's Desktop
$t = Get-CimInstance Win32_Process -Filter "Name='PBIDesktop.exe'" | ? { $_.CommandLine -match '<Name>\.pbip' }
foreach ($i in $t) { $p = Get-Process -Id $i.ProcessId; $p.CloseMainWindow() | Out-Null
  if (-not $p.WaitForExit(30000)) { throw "Desktop $($i.ProcessId) did not exit - look for a save dialog (SKILL §1a), never Kill" } }

# open: only when no PBIDesktop.exe is left (SKILL §1a)
if (Get-Process PBIDesktop -ErrorAction SilentlyContinue) { throw 'a Desktop is still open - do not open another' }
Start-Process -FilePath "<path>\<Name>.pbip"
do { Start-Sleep -Seconds 10; $q = Get-Process PBIDesktop -ErrorAction SilentlyContinue }
while (($q | % { $_.MainWindowTitle }) -notmatch '<Name>')
```

⚠ With unsaved changes `CloseMainWindow` opens the save dialog and hangs there. Never `Kill`.
An instance the repo owner has not touched (an engine gate run, a DAX check) ⇒ press *Don't save* yourself with `GateClose.DontSave` of
`scripts/pbi_gate.py`; an instance open on the real file for the owner to look at ⇒ stop and ask (SKILL §1a).
`Get-Process` / CIM hangs in the agent's PowerShell tool ⇒ use `tasklist` / `wmic` from Bash.

## Capture the screen when the window is covered

`CopyFromScreen` takes exactly the pixels on screen, so a window lying on top is what gets captured, and forcing
Power BI to the front often fails because Windows locks the foreground. `PrintWindow` draws the content of
the window itself and does not have this problem:

```powershell
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;using System.Runtime.InteropServices;using System.Drawing;
public class PW{
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
 public struct RECT{public int L,T,R,B;}
 public static Bitmap Grab(IntPtr h){
   RECT r; GetWindowRect(h, out r);
   Bitmap b = new Bitmap(r.R-r.L, r.B-r.T);
   using(Graphics g = Graphics.FromImage(b)){
     IntPtr dc = g.GetHdc(); PrintWindow(h, dc, 2); g.ReleaseHdc(dc); }
   return b; }
}
"@ -ReferencedAssemblies System.Drawing
$w = Get-Process PBIDesktop | ? { $_.MainWindowTitle -ne '' } | Select -First 1
[PW]::Grab($w.MainWindowHandle).Save("out.png", [System.Drawing.Imaging.ImageFormat]::Png)
```

Flag `2` is `PW_RENDERFULLCONTENT` — without it the areas drawn by the GPU come out black.

## Read an old `.pbix` for comparison (read only, Desktop not opened)

```python
import zipfile, json
z = zipfile.ZipFile(r"<path>\<file>.pbix")
lay = json.loads(z.read('Report/Layout').decode('utf-16-le'))   # usually utf-16-le
for s in sorted(lay['sections'], key=lambda x: x.get('ordinal', 0)):
    cfg = json.loads(s.get('config', '{}'))
    print(s['displayName'], len(s.get('visualContainers', [])), 'hidden' if cfg.get('visibility') == 1 else '')
bookmarks = json.loads(lay.get('config', '{}')).get('bookmarks', [])
```

A hidden page carries `config.visibility == 1` — do not count it among the official pages.

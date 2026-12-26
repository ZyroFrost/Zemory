# gate-cage.ps1 - runs ONE command in a Windows Job Object "cage": a RAM ceiling for the WHOLE process tree + low priority.
#
# Why (measured 2026-08-27): the zemory gate once took 7-10 GB (the ONNX arena of the test that embeds long messages grew to
# 6.1 GB in one file; daemon + embed child ~4 GB), a 16 GB machine ran over, the agent session died in the middle of the gate
# TWICE and took sessions of other repos down with it. Settled by the user: 4 GB for the WHOLE TREE, low priority, slower is fine.
# Node's `--max-old-space-size` can NOT do this: it only limits the V8 heap, and the part that grows is native.
#
# A Job Object is the only mechanism of Windows that pins the total RAM of a process tree (JOB_OBJECT_LIMIT_JOB_MEMORY): over
# the ceiling an allocation FAILS inside the cage (a red test with a clear error), NOBODY else runs out of RAM.
# KILL_ON_JOB_CLOSE: closing the cage ends every child, none is left behind.
#
# Use:  powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/gate-cage.ps1 -- node backend/scripts/run-tests.mjs
# Env:  ZEMORY_GATE_RAM_MB (default 4096), ZEMORY_GATE_PRIORITY (BelowNormal | Idle | Normal; default BelowNormal)
# Not Windows: this script does not apply; the runner runs by itself (see run-tests.mjs).
# NO param(): PowerShell would match node's `-e`/`-p` against script parameters ("AmbiguousParameter").
# $args keeps every token as typed.
$Cmd = @($args)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8 # Vietnamese in the log does not turn into mojibake
if ($Cmd.Count -gt 0 -and $Cmd[0] -eq "--") { $Cmd = $Cmd[1..($Cmd.Count - 1)] }
# OUTPUT MUST BE ASCII: PowerShell 5.1 reads a BOM-less .ps1 as the ANSI code page, so any non-ASCII
# string it prints comes out garbled (measured 2026-09-25: "đỉnh RAM" printed as "Ä‘á»‰nh RAM").
if (-not $Cmd -or $Cmd.Count -eq 0) { Write-Error "gate-cage: no command to run"; exit 2 }

$limitMb = [int]([Environment]::GetEnvironmentVariable("ZEMORY_GATE_RAM_MB"))
if ($limitMb -le 0) { $limitMb = 4096 }
$prio = [Environment]::GetEnvironmentVariable("ZEMORY_GATE_PRIORITY")
if (-not $prio) { $prio = "BelowNormal" }

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class JobCage {
  [StructLayout(LayoutKind.Sequential)] struct IO_COUNTERS { public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount; }
  [StructLayout(LayoutKind.Sequential)] struct JOBOBJECT_BASIC_LIMIT_INFORMATION {
    public long PerProcessUserTimeLimit; public long PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize; public UIntPtr MaximumWorkingSetSize;
    public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass; public uint SchedulingClass; }
  [StructLayout(LayoutKind.Sequential)] struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
    public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation; public IO_COUNTERS IoInfo; public UIntPtr ProcessMemoryLimit; public UIntPtr JobMemoryLimit; public UIntPtr PeakProcessMemoryUsed; public UIntPtr PeakJobMemoryUsed; }
  const uint JOB_OBJECT_LIMIT_JOB_MEMORY = 0x200; const uint JOB_OBJECT_LIMIT_PRIORITY_CLASS = 0x20; const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;
  const int JobObjectExtendedLimitInformation = 9;
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int cls, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, uint len);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
  [DllImport("kernel32.dll")] static extern bool QueryInformationJobObject(IntPtr job, int cls, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, uint len, IntPtr ret);
  static IntPtr job;
  public static void Create(ulong limitBytes, uint priorityClass) {
    job = CreateJobObject(IntPtr.Zero, null);
    if (job == IntPtr.Zero) throw new Exception("CreateJobObject failed");
    var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_JOB_MEMORY | JOB_OBJECT_LIMIT_PRIORITY_CLASS | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    info.BasicLimitInformation.PriorityClass = priorityClass;
    info.JobMemoryLimit = (UIntPtr)limitBytes;
    if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, ref info, (uint)Marshal.SizeOf(info))) throw new Exception("SetInformationJobObject failed");
  }
  public static void Assign(IntPtr proc) { if (!AssignProcessToJobObject(job, proc)) throw new Exception("AssignProcessToJobObject failed (process already in another job?)"); }
  public static ulong Peak() { var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION(); QueryInformationJobObject(job, JobObjectExtendedLimitInformation, ref info, (uint)Marshal.SizeOf(info), IntPtr.Zero); return (ulong)info.PeakJobMemoryUsed; }
}
"@

# PriorityClass constants of Win32: BelowNormal 0x4000, Idle 0x40, Normal 0x20
$prioCode = switch ($prio) { "Idle" { 0x40 } "Normal" { 0x20 } default { 0x4000 } }
[JobCage]::Create([uint64]$limitMb * 1MB, [uint32]$prioCode)

# .NET cannot start a command SUSPENDED (CREATE_SUSPENDED); instead: start it, assign it to the job AT ONCE, then let it run on.
# The few ms before the assignment are acceptable: node has not spawned a child yet.
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $Cmd[0]
$psi.Arguments = ($Cmd | Select-Object -Skip 1 | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join " "
$psi.UseShellExecute = $false
$psi.WorkingDirectory = (Get-Location).Path
$p = [System.Diagnostics.Process]::Start($psi)
[JobCage]::Assign($p.Handle)
Write-Host ("[gate-cage] limit {0} MB, priority {1}, pid {2}" -f $limitMb, $prio, $p.Id)
$p.WaitForExit()
$peakMb = [int]([JobCage]::Peak() / 1MB)
Write-Host ("[gate-cage] peak RAM (whole tree): {0} MB / limit {1} MB, exit {2}" -f $peakMb, $limitMb, $p.ExitCode)
exit $p.ExitCode

// Stops automation browsers started by the test harness: only processes whose command line points into this repository's .tmp\profile-* folders.
// Prints the number stopped and exits non-zero when any remain. It never touches other browser processes.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const MARK = 'listingcheck-extension\\.tmp\\profile-';
function listing() {
  // The marker is split in two so the PowerShell process that lists the others does not match itself.
  const m = MARK.toLowerCase();
  const script = `$m = '${m.slice(0, 10)}' + '${m.slice(10)}'; Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.ToLower().Contains($m) } | ForEach-Object { $_.ProcessId }`;
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
  return (r.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).map(Number);
}
export function reapBrowsers() {
  const pids = listing();
  for (const pid of pids) spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`], { encoding: 'utf8' });
  const left = listing();
  return { stopped: pids.length - left.length, remaining: left.length };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { stopped, remaining } = reapBrowsers();
  console.log(`reap-browsers: stopped ${stopped}, remaining ${remaining}`);
  process.exit(remaining ? 1 : 0);
}

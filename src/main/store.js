'use strict';
// The real purchase of the full version, through the Microsoft Store (an add-on, "durable", 5.99 USD).
//
// No native module and no download: the purchase itself happens in the Store app
// (ms-windows-store://pdp/?ProductId=<add-on Store ID>), and the license is read from Windows
// with the Windows.Services.Store API through PowerShell, which ships with every Windows 10/11.
// A process started by a packaged (MSIX) app runs with the app's package identity, so the
// Store answers for this app.
//
// Works only in the Store package (process.windowsStore) and only once ADDON_STORE_ID is filled
// in: the add-on's Store ID from Partner Center (Add-ons -> the add-on -> "Store ID", 12 characters).

const { execFile } = require('child_process');
const { shell } = require('electron');

// The "Full version" add-on (Durable, product ID FullVersion) in Partner Center.
const ADDON_STORE_ID = process.env.DISKBACKUP_ADDON_ID || '9NZRFH9718TH';

const available = () => process.windowsStore === true && /^[0-9A-Z]{12}$/.test(ADDON_STORE_ID);

// PowerShell 5.1: load the WinRT types, wait for the async call, and print { ok, active } as JSON.
// The add-on licenses are keyed by "<Store ID>/<SKU>", so the key must start with the Store ID.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
  [Windows.Services.Store.StoreContext, Windows.Services.Store, ContentType = WindowsRuntime] | Out-Null
  $ctx = [Windows.Services.Store.StoreContext]::GetDefault()
  $task = $asTask.MakeGenericMethod([Windows.Services.Store.StoreAppLicense]).Invoke($null, @($ctx.GetAppLicenseAsync()))
  $null = $task.Wait(30000)
  $lic = $task.Result
  $active = $false
  foreach ($kv in $lic.AddOnLicenses) {
    if ($kv.Key.StartsWith($env:DISKBACKUP_ADDON_ID) -and $kv.Value.IsActive) { $active = $true }
  }
  @{ ok = $true; active = $active } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
`;

/** Asks Windows whether this user owns the full-version add-on. Resolves { ok, active } or { ok: false, error }. */
function checkAddOn() {
  if (!available()) return Promise.resolve({ ok: false, error: 'not a Store package' });
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], {
      windowsHide: true,
      timeout: 45000,
      env: { ...process.env, DISKBACKUP_ADDON_ID: ADDON_STORE_ID },
    }, (err, stdout) => {
      try {
        const line = String(stdout).trim().split(/\r?\n/).pop();
        resolve(JSON.parse(line));
      } catch {
        resolve({ ok: false, error: err ? err.message : 'no answer from the Store' });
      }
    });
  });
}

/** Opens the add-on's page in the Store app, where the user buys it. */
function openPurchase() {
  return shell.openExternal(`ms-windows-store://pdp/?ProductId=${ADDON_STORE_ID}`);
}

module.exports = { available, checkAddOn, openPurchase, ADDON_STORE_ID };

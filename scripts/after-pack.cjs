// Signs the Mac app. With SNOWPALS_SIGN (the name or fingerprint of a "Developer ID Application" certificate in the
// keychain) every program file in it is signed for that developer, as Apple's check asks; scripts/release-mac.sh sets it.
// Without it the app is signed "ad hoc" (for no named developer), which an Apple chip insists on before it will run
// anything: fine for trying out, not for sharing. For a universal app this is called for each chip's half and then for the
// two joined up: only the joined one is signed.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });
/** The first four bytes of a Mac program file, for one chip or for several. */
const PROGRAM = new Set(['cffaedfe', 'cafebabe', 'cafebabf']);
function isProgram(file) {
  const head = Buffer.alloc(4), f = fs.openSync(file, 'r');
  try { fs.readSync(f, head, 0, 4, 0); } finally { fs.closeSync(f); }
  return PROGRAM.has(head.toString('hex'));
}
const filesUnder = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
  const at = path.join(dir, f.name);
  return f.isDirectory() ? filesUnder(at) : f.isFile() ? [at] : []; // links are left out, so each file is met once
});

function signForDeveloper(app, who) {
  const sign = (...args) => run('codesign', ['--force', '--timestamp', '--options', 'runtime', '--sign', who, ...args]);
  const allowed = ['--entitlements', path.join(__dirname, '../build/entitlements.mac.plist')];
  const parts = path.join(app, 'Contents/Frameworks');
  // From the inside out: a signature covers what is within it.
  for (const file of filesUnder(parts).filter(isProgram)) sign(file);
  const inside = fs.readdirSync(parts);
  for (const f of inside.filter((name) => name.endsWith('.framework'))) sign(path.join(parts, f));
  for (const f of inside.filter((name) => name.endsWith('.app'))) sign(...allowed, path.join(parts, f));
  sign(...allowed, app);
}

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  // The halves are built in folders ending "-temp".
  if (context.appOutDir.endsWith('-temp')) return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  if (process.env.SNOWPALS_SIGN) signForDeveloper(app, process.env.SNOWPALS_SIGN);
  else run('codesign', ['--force', '--deep', '--sign', '-', app]);
  run('codesign', ['--verify', '--deep', '--strict', app]);
  const chips = execFileSync('lipo', ['-archs', path.join(app, 'Contents/MacOS', context.packager.appInfo.productFilename)]).toString();
  if (!chips.includes('x86_64') || !chips.includes('arm64')) throw new Error(`The Mac app should hold both chips, not: ${chips}`);
};

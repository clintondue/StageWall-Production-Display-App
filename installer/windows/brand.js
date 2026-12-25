// Gives the Windows program StageWall's icon and file details instead of Electron's.
//   node brand.js <program.exe> <icon.ico> <name> <version>
const fs = require('fs'), path = require('path');
const [, , exe, ico, name, version] = process.argv;
(async () => {
  const { load } = require(path.join(process.env.RESEDIT, 'node_modules/resedit/cjs.cjs'));
  const R = await load();
  const pe = R.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true }), res = R.NtExecutableResource.from(pe);
  const icons = R.Data.IconFile.from(fs.readFileSync(ico)).icons.map(i => i.data);
  const groups = R.Resource.IconGroupEntry.fromEntries(res.entries);
  if (!groups.length) throw new Error('no icon found in ' + exe);
  for (const g of groups) R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, icons);
  const v = [...version.split('.').map(Number), 0, 0, 0, 0].slice(0, 4);
  for (const vi of R.Resource.VersionInfo.fromEntries(res.entries)) {
    vi.setFileVersion(...v); vi.setProductVersion(...v);
    for (const l of vi.getAllLanguagesForStringValues())
      vi.setStringValues(l, { FileDescription: name, ProductName: name, InternalName: name, OriginalFilename: name + '.exe',
        CompanyName: 'Clinton Due', LegalCopyright: 'Copyright 2026 Clinton Due', FileVersion: version, ProductVersion: version });
    vi.outputToResourceEntries(res.entries);
  }
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
  console.log(`  icon and details set on ${name}.exe`);
})().catch(e => { console.error('Could not set the icon: ' + e.message); process.exit(1); });

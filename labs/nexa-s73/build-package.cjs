// NEXA S7.9 - builds the NEXA-S79-WINDOWS-PACKAGE folder (zip-ready; no zip binary needed) and its deterministic SHA-256 manifest.
// Local only, no network. usage:
//   node build-package.cjs            writes labs/nexa-s73/S73-MANIFEST.json and labs/nexa-s73/dist/NEXA-S79-WINDOWS-PACKAGE/ (flat folder)
//   node build-package.cjs --check    exits 1 if the committed manifest does not match the sources (no writes)
// The executor (Run-NEXA-S73.ps1) verifies EVERY file listed here before running; packageHash = SHA-256 of S73-MANIFEST.json (the manifest does not list itself).
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const HERE=__dirname,ROOT=path.resolve(HERE,'..','..');
const PACKAGE_NAME='NEXA-S79-WINDOWS-PACKAGE';
const SHIPPED=[['Run-NEXA-S73.ps1',HERE],['RUN-NEXA-S73.cmd',HERE],['README_PT.txt',HERE],['serve-selftest.cjs',HERE],['windows-selftest.html',HERE],['report-tools.js',HERE],['nexa-audio-checkpoint-p0.js',ROOT]];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function build(){
  const files={};for(const [n,dir] of SHIPPED.slice().sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0))files[n]=sha(fs.readFileSync(path.join(dir,n)));
  const manifest=JSON.stringify({package:PACKAGE_NAME,schema:2,files},null,1)+'\n';
  return{manifest,packageHash:sha(Buffer.from(manifest)),files};
}
function main(){
  const b=build(),mp=path.join(HERE,'S73-MANIFEST.json');
  if(process.argv.includes('--check')){const cur=fs.existsSync(mp)?fs.readFileSync(mp,'utf8'):'';if(cur!==b.manifest){console.error('S73-MANIFEST.json is stale: run node labs/nexa-s73/build-package.cjs');process.exit(1)}console.log('manifest OK packageHash='+b.packageHash);return}
  fs.writeFileSync(mp,b.manifest);
  const out=path.join(HERE,'dist',PACKAGE_NAME);fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
  for(const [n,dir] of SHIPPED)fs.copyFileSync(path.join(dir,n),path.join(out,n));
  fs.copyFileSync(mp,path.join(out,'S73-MANIFEST.json'));
  console.log(PACKAGE_NAME+' -> '+out+'\nfiles: '+Object.keys(b.files).length+'\npackageHash='+b.packageHash);
}
module.exports={build,SHIPPED,PACKAGE_NAME};
if(require.main===module)main();

// Build only the new adapter; do not rebuild or touch accepted music providers.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const dependencyRoot=fs.existsSync(path.join(__dirname,'node_modules/esbuild/package.json'))?__dirname:path.resolve(__dirname,'../../juzi-folia-research/source');
const esbuild=createRequire(path.join(dependencyRoot,'package.json'))('esbuild');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const source=path.join(__dirname,'quanmin-entry.mjs');
 const outfile=path.join(root,'quanmin-integration/build/quanmin.js');
 await esbuild.build({entryPoints:[source],outfile,bundle:true,platform:'browser',format:'esm',external:['node:crypto'],minify:true});
 console.log('Built isolated adapter: quanmin-integration/build/quanmin.js');
 // Copy to Pages Functions only after H5 playback and access have been verified.
})();

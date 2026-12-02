import {cp,mkdir} from 'node:fs/promises'
import {build} from 'esbuild'
await mkdir('dist',{recursive:true})
await cp('public','dist',{recursive:true})
await build({entryPoints:['client/aula.js'],bundle:true,minify:true,outdir:'dist/assets',loader:{'.woff2':'file','.woff':'file','.ttf':'file'},assetNames:'fonts/[name]-[hash]',legalComments:'eof'})

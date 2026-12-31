import {spawnSync} from 'node:child_process'
import {mkdirSync,cpSync,rmSync,existsSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {transformSync} from 'esbuild'
import {gameShelf} from '../public/games.js'
import games from '../content/games.json' with {type:'json'}
import path from 'node:path'
import {homePage,readsIndex} from '../integration/collections.mjs'
import {projectSummaries} from '../integration/projects.mjs'
process.env.BUILD_YEAR = String(new Date().getUTCFullYear())
function run(executable,args){
 const result=spawnSync(executable,args,{stdio:'inherit'})
 if(result.error) throw result.error
 if(result.status!==0) process.exit(result.status??1)
}
run('trunk',['build','--release','--locked'])
// Only the generated output directory is replaced.
const out=path.resolve('dist')
if(existsSync(out)) rmSync(out,{recursive:true})
mkdirSync(out,{recursive:true})
cpSync('public',out,{recursive:true})
cpSync('node_modules/socket.io-client/dist/socket.io.esm.min.js',path.join(out,'socket.io.js'))
cpSync('.trunk',out,{recursive:true,filter:f=>!['index.html','.trunk-lock'].includes(path.basename(f))})
run(process.execPath,['node_modules/@tailwindcss/cli/dist/index.mjs','-i','styles/entry.css','-o','dist/site.css','--minify'])
run('cargo',['run','--locked','--quiet','--bin','prerender'])
// Useful static fallbacks; hosted requests render the current published library.
writeFileSync('dist/index.html',await homePage(await projectSummaries(null),[]))
writeFileSync('dist/reads/index.html',await readsIndex([]))
for (const [file,compact] of [['dist/index.html',true],['dist/personal/index.html',false]]) {
 const shell=readFileSync(file,'utf8')
 writeFileSync(file,shell.replace('{{GAMES}}',()=>gameShelf(games.items,compact)))
}
for (const file of readdirSync(out,{recursive:true}).filter(file=>file.endsWith('.js'))) {
 const destination=path.join(out,file)
 const {code}=transformSync(readFileSync(destination,'utf8'),{minify:true,target:'es2022',legalComments:'eof'})
 writeFileSync(destination,code)
}
run(process.execPath,['scripts/check-static.mjs'])

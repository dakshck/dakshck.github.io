import http from 'node:http'
import {handle} from '../integration/content.mjs'
import {storage} from '../integration/store.mjs'
import {createClient} from '@libsql/client'
// Local previews never connect to the hosted database.
const localDatabases={'1':'file::memory:',persist:'file:.local-writing.db'}
const localUrl=localDatabases[process.env.LOCAL_WRITING]
const store=typeof localUrl==='string'?storage(createClient({url:localUrl})):null
import path from 'node:path'
import {readFile,stat,access} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const exec=promisify(execFile)
const root=path.resolve('dist')
const port=Number(process.env.PORT||4174)
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.mp3':'audio/mpeg','.woff2':'font/woff2','.xml':'application/xml','.txt':'text/plain'}
const previewCache=new Map()
async function api(name, fresh, history=false){
 const key=history?name+"-history":name
 const hit=previewCache.get(key)
 if(!fresh && hit && hit.expires>Date.now())return hit.body
 const binary=path.join(process.env.CARGO_TARGET_DIR||'target','debug',name+(process.platform==='win32'?'.exe':''))
 let body
 try{await access(binary);body=JSON.parse((await exec(path.resolve(binary),history?['--local','--history']:['--local'],{timeout:20000})).stdout)}
 catch{body=name==='spotify'?{status:'unavailable'}:name==='repositories'?null:{source:'Snapshot',calendar:JSON.parse(await readFile('content/calendar.json','utf8'))}}
 previewCache.set(key,{body,expires:Date.now()+(history?(Array.isArray(body?.items)?45000:2000):{spotify:1000,repositories:300000,contributions:1800000})[name]})
 return body
}
await access(path.join(root,'index.html')).catch(()=>{throw Error('Build the portfolio first with npm run build.')})
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url||'/','http://127.0.0.1')
  const legacy=/^\/projects\/notes\/([a-z0-9-]+)\/?$/.exec(url.pathname)
  if (legacy) {res.writeHead(308,{Location:'/projects/'+legacy[1]+'/'+url.search}).end();return}
  if(url.pathname==='/' || /^\/reads\/?$/.test(url.pathname) || /^\/(api\/content\/?|reads\/[a-z0-9-]+\/?|projects(?:\/(?!repos(?:\/|$))[a-z0-9-]+)?\/?|entries\.xml)$/.test(url.pathname)){
   const request=new Request('http://'+req.headers.host+url.pathname+url.search,{
    method:req.method,headers:req.headers,...(req.method==='POST'?{body:req,duplex:'half'}:{})
   })
   const result=await handle(request,store)
   res.writeHead(result.status,Object.fromEntries(result.headers))
   res.end(req.method==='HEAD'?undefined:Buffer.from(await result.arrayBuffer()))
   return
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'}).end();return}
  const match=/^\/api\/(spotify|contributions|repositories)\/?$/.exec(url.pathname)
  if(match){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(req.method==='HEAD'?'':JSON.stringify(await api(match[1],match[1]==='spotify' && url.search==='?live=1',match[1]==='spotify' && url.search==='?history=1')));return}
  let file=path.resolve(root,'.'+decodeURIComponent(url.pathname))
  if(file!==root && !file.startsWith(root+path.sep)){res.writeHead(403).end();return}
  if((await stat(file)).isDirectory()){
   if(!url.pathname.endsWith('/')){res.writeHead(308,{Location:url.pathname+'/'+url.search}).end();return}
   file=path.join(file,'index.html')
  }
  const buf=await readFile(file)
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'})
  res.end(req.method==='HEAD'?undefined:buf)
 }catch{res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'});res.end(await readFile(path.join(root,'404.html')).catch(()=>'Not found'))}
})
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Port '+port+' is already in use. Set PORT to choose another.':e.message);process.exitCode=1})
server.listen(port,'127.0.0.1',()=>console.log('Portfolio preview: http://127.0.0.1:'+port+'/'))

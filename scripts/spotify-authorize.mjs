import http from 'node:http'
import {randomBytes,timingSafeEqual} from 'node:crypto'
const {SPOTIFY_CLIENT_ID:id,SPOTIFY_CLIENT_SECRET:secret}=process.env
if(!id||!secret) throw Error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in this terminal first.')
const redirect='http://127.0.0.1:8888/callback'
const state=randomBytes(32).toString('hex')
const url=new URL('https://accounts.spotify.com/authorize')
url.search=new URLSearchParams({client_id:id,response_type:'code',redirect_uri:redirect,state,scope:'user-read-currently-playing user-read-recently-played'}).toString()
const server=http.createServer(async(req,res)=>{
 const callback=new URL(req.url,redirect)
 if(callback.pathname!=='/callback'){res.writeHead(404).end();return}
 const supplied=Buffer.from(callback.searchParams.get('state')||'')
 if(supplied.length!==state.length||!timingSafeEqual(Buffer.from(state),supplied)){res.writeHead(400).end('Invalid authorization state.');return}
 try{
  const code=callback.searchParams.get('code')
  if(!code)throw Error('Authorization was declined.')
  const response=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64')},body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:redirect}),signal:AbortSignal.timeout(10000)})
  const data=await response.json()
  if(!response.ok||!data.refresh_token)throw Error('Token exchange failed. Verify your app credentials and redirect URI.')
  res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"})
  res.end('Copy this value directly into the sensitive SPOTIFY_REFRESH_TOKEN environment variable in Vercel, then close this tab.\n\n'+data.refresh_token)
 }catch(e){res.writeHead(400).end(e.message)}
 finally{server.close()}
})
server.listen(8888,'127.0.0.1',()=>console.log('Open this authorization URL in your browser:\n'+url))
server.setTimeout(15000)
setTimeout(()=>server.close(),300000).unref()

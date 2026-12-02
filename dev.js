import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {resolve,sep,extname} from 'node:path'
import auth from './api/auth.js'
import study from './api/study.js'
import chat from './api/chat.js'
import billing from './api/billing.js'
import webhook from './api/webhook.js'
const handlers={'/api/auth':auth,'/api/chat':chat,'/api/billing':billing,'/api/study':study}
const root=resolve('dist'), port=Number(process.env.PORT||3000)
process.env.APP_URL??='http://localhost:'+port
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'}
http.createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://localhost')
 if(u.pathname.startsWith('/api/')){
 const chunks=[];let size=0
 for await(const chunk of req){size+=chunk.length;if(size>131072){res.writeHead(413).end();return}chunks.push(chunk)}
 const raw=Buffer.concat(chunks)
 if(u.pathname==='/api/webhook'){const r=await webhook.fetch(new Request(u,{method:req.method,headers:req.headers,body:req.method==='POST'?raw:undefined}));res.writeHead(r.status).end();return}
 const handler=handlers[u.pathname];if(!handler){res.writeHead(404).end();return}
 req.query=Object.fromEntries(u.searchParams);req.body=raw.length?JSON.parse(raw):{}
 res.status=code=>{res.statusCode=code;return res};res.json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))};res.redirect=(code,path)=>{res.writeHead(code,{Location:path});res.end()}
 await handler(req,res);return
 }
 const file=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname))
 if(!file.startsWith(root+sep)){res.writeHead(404).end();return}
 const bytes=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(bytes)
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('Margen en http://localhost:'+port))

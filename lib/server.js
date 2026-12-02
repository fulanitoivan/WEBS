export function problem(status,message){return Object.assign(new Error(message),{status,publicMessage:message})}
export function fail(res,e){return res.status(e.status||503).json({error:e.publicMessage||'El servicio no está disponible. Inténtalo más tarde.'})}
export function origin(req){
  if(req.method==='GET') return
  const allowed=new Set([process.env.APP_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL,process.env.VERCEL_URL].filter(Boolean).map(value=>{try{return new URL(value.includes('://')?value:'https://'+value).origin}catch{return ''}}).filter(Boolean))
  if(!req.headers.origin||!allowed.has(req.headers.origin)) throw problem(403,'Vuelve a abrir la aplicación para continuar.')
}
export async function sb(path,options={},key=process.env.SUPABASE_SERVICE_ROLE_KEY,token=key){
  if(!process.env.SUPABASE_URL||!key) throw problem(503,'Falta configurar SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en Vercel.')
  const headers={apikey:key,'Content-Type':'application/json',...options.headers}
  if(token!==key || !key.startsWith('sb_')) headers.Authorization='Bearer '+token
  let r
  try{r=await fetch(new URL(path,process.env.SUPABASE_URL),{method:options.method,headers,body:options.body===undefined?undefined:JSON.stringify(options.body),signal:AbortSignal.timeout(12000)})}catch{throw problem(503,'No se pudo conectar con Supabase. Comprueba SUPABASE_URL en Vercel.')}
  if(!r.ok){
    const detail=await r.json().catch(()=>({}))
    const reference=/^(?:[A-Z0-9_]{3,30}|[a-z_]{3,40})$/.test(detail?.code)?detail.code:'HTTP-'+r.status
    const resource=path.split('?')[0].split('/').pop()
    console.error('supabase_request_failed',{resource,status:r.status,reference})
    if(r.status===429)throw problem(429,'Demasiados intentos. Espera unos minutos.')
    if(path==='/auth/v1/user' && [401,403].includes(r.status))throw problem(401,'Vuelve a iniciar sesión.')
    throw problem(503,'No se pudo completar la operación en Supabase ('+resource+', '+reference+').')
  }
  const raw=await r.text();return raw?JSON.parse(raw):null
}
export const db=(path,options)=>sb('/rest/v1/'+path,options)
export function cookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split('=')))}
export async function user(req){
  origin(req)
  const token=cookies(req).m_access
  if(!token) throw problem(401,'Inicia sesión para continuar.')
  if(!process.env.SUPABASE_ANON_KEY)throw problem(503,'Falta configurar SUPABASE_ANON_KEY en Vercel.')
  return sb('/auth/v1/user',{},process.env.SUPABASE_ANON_KEY,token)
}
export function method(req,allow){if(!allow.includes(req.method))throw problem(405,'Método no permitido.')}

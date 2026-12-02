export function problem(status,message){return Object.assign(new Error(message),{status,publicMessage:message})}
export function fail(res,e){return res.status(e.status||503).json({error:e.publicMessage||'El servicio no está disponible. Inténtalo más tarde.'})}
export function origin(req){
  if(req.method==='GET') return
  const allowed=new Set([process.env.APP_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL,process.env.VERCEL_URL].filter(Boolean).map(value=>{try{return new URL(value.includes('://')?value:'https://'+value).origin}catch{return ''}}).filter(Boolean))
  if(!req.headers.origin||!allowed.has(req.headers.origin)) throw problem(403,'Vuelve a abrir la aplicación para continuar.')
}
export async function sb(path,options={},key=process.env.SUPABASE_SERVICE_ROLE_KEY,token=key){
  if(!process.env.SUPABASE_URL||!key) throw problem(503,'Falta configurar SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en Vercel.')
  let r
  try{r=await fetch(new URL(path,process.env.SUPABASE_URL),{method:options.method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...options.headers},body:options.body===undefined?undefined:JSON.stringify(options.body),signal:AbortSignal.timeout(12000)})}catch{throw problem(503,'No se pudo conectar con Supabase. Comprueba SUPABASE_URL en Vercel.')}
  if(!r.ok){const detail=await r.json().catch(()=>({}));console.error('supabase_request_failed',{path,status:r.status,code:detail.code});if(r.status===429)throw problem(429,'Demasiados intentos. Espera unos minutos.');if(r.status===401)throw problem(503,'Supabase rechazó las claves. Revisa SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY en Vercel.');throw problem(503,'Supabase no pudo completar la solicitud. Comprueba las claves de Vercel y que ambos archivos SQL se ejecutaran.')}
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

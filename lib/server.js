export function problem(status,message){return Object.assign(new Error(message),{status,publicMessage:message})}
export function fail(res,e){return res.status(e.status||503).json({error:e.publicMessage||'El servicio no está disponible. Inténtalo más tarde.'})}
export function origin(req){
  if(req.method!=='GET' && (!process.env.APP_URL || req.headers.origin!==new URL(process.env.APP_URL).origin)) throw problem(403,'Vuelve a abrir la aplicación para continuar.')
}
export async function sb(path,options={},key=process.env.SUPABASE_SERVICE_ROLE_KEY,token=key){
  if(!process.env.SUPABASE_URL||!key) throw problem(503,'El servicio de cuentas está pendiente de configuración.')
  const r=await fetch(new URL(path,process.env.SUPABASE_URL),{method:options.method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...options.headers},body:options.body===undefined?undefined:JSON.stringify(options.body),signal:AbortSignal.timeout(12000)})
  if(!r.ok) throw problem(r.status===429?429:r.status===401?401:503,r.status===429?'Demasiados intentos. Espera unos minutos.':r.status===401?'Vuelve a iniciar sesión.':'No se pudo completar la operación.')
  const raw=await r.text();return raw?JSON.parse(raw):null
}
export const db=(path,options)=>sb('/rest/v1/'+path,options)
export function cookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split('=')))}
export async function user(req){
  origin(req)
  const token=cookies(req).m_access
  if(!token) throw problem(401,'Inicia sesión para continuar.')
  if(!process.env.SUPABASE_ANON_KEY)throw problem(503,'Falta configurar las cuentas.')
  return sb('/auth/v1/user',{},process.env.SUPABASE_ANON_KEY,token)
}
export function method(req,allow){if(!allow.includes(req.method))throw problem(405,'Método no permitido.')}

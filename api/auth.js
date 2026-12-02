
import {sb,fail,user,origin,cookies,problem,method} from '../lib/server.js'
import {deleteBilling} from '../lib/stripe.js'
function session(res,tokens={}){
  const flags='; HttpOnly; SameSite=Lax; Path=/'+(process.env.APP_URL?.startsWith('https:')?'; Secure':'')
  res.setHeader('Set-Cookie',['m_access='+(tokens.access_token||'')+'; Max-Age='+(tokens.expires_in||0)+flags,'m_refresh='+(tokens.refresh_token||'')+'; Max-Age='+(tokens.refresh_token?2592000:0)+flags])
}
function verifyFailure(error){
  if(error.status===400||error.status===429)return problem(error.status,error.status===429?'Demasiados intentos. Espera un poco y vuelve a probar.':'El enlace no es válido o ya se utilizó. Vuelve a intentarlo desde la página de acceso.')
  return error
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  try{
    method(req,['GET','POST']); origin(req)
    const auth=(path,body)=>sb('/auth/v1/'+path,{method:'POST',body},process.env.SUPABASE_ANON_KEY)
    if(req.method==='GET'){
      const token_hash=req.query?.token_hash,type=req.query?.type
      if(typeof token_hash!=='string'||token_hash.length>512||!['signup','email','magiclink'].includes(type))throw problem(400,'El enlace está incompleto. Vuelve a intentarlo desde la página de acceso.')
      try{session(res,await auth('verify',{token_hash,type}))}catch(e){throw verifyFailure(e)}
      return res.redirect(303,'/aula.html')
    }
    const {action,email,access_token,refresh_token,expires_in}=req.body||{}
    if(action==='google'){
      if(!process.env.SUPABASE_URL||!process.env.APP_URL)throw problem(503,'Falta configurar SUPABASE_URL o APP_URL en Vercel.')
      const target=new URL('/auth/v1/authorize',process.env.SUPABASE_URL)
      target.searchParams.set('provider','google');target.searchParams.set('redirect_to',new URL('/aula.html',process.env.APP_URL).href)
      return res.json({url:target.href})
    }
    if(action==='session'){
      if(typeof access_token!=='string'||access_token.length>4096||typeof refresh_token!=='string'||refresh_token.length>4096)throw problem(400,'La respuesta de Google no es válida.')
      if(!process.env.SUPABASE_ANON_KEY)throw problem(503,'Falta configurar SUPABASE_ANON_KEY en Vercel.')
      try{await sb('/auth/v1/user',{},process.env.SUPABASE_ANON_KEY,access_token)}catch(e){if(e.status===401||e.status===503)throw problem(401,'La sesión de Google ha caducado. Vuelve a intentarlo.');throw e}
      session(res,{access_token,refresh_token,expires_in:Number.isInteger(expires_in)?Math.min(expires_in,3600):3600})
    }
    if(action==='logout'){const t=cookies(req).m_access;if(t)await sb('/auth/v1/logout?scope=local',{method:'POST'},process.env.SUPABASE_ANON_KEY,t);session(res)}
    else if(action==='delete'){const u=await user(req);await deleteBilling(u.id);await sb('/auth/v1/admin/users/'+u.id,{method:'DELETE'});session(res)}
    else if(action==='refresh'){const t=cookies(req).m_refresh;if(!t)throw problem(401,'Inicia sesión.');try{session(res,await auth('token?grant_type=refresh_token',{refresh_token:t}))}catch(e){if(e.status===503)throw problem(401,'Inicia sesión de nuevo.');throw e}}
    else if(action==='send'){
      if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw problem(400,'Revisa el correo electrónico.')
      await auth('otp',{email,create_user:true})
    }
    else throw problem(400,'Acción no válida.')
    res.json({ok:true})
  }catch(e){fail(res,e)}
}

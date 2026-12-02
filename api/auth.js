import {sb,fail,user,origin,cookies,problem,method} from '../lib/server.js'
import {deleteBilling} from '../lib/stripe.js'
function session(res,tokens={}){
  const flags='; HttpOnly; SameSite=Lax; Path=/'+(process.env.APP_URL?.startsWith('https:')?'; Secure':'')
  res.setHeader('Set-Cookie',['m_access='+(tokens.access_token||'')+'; Max-Age='+(tokens.expires_in||0)+flags,'m_refresh='+(tokens.refresh_token||'')+'; Max-Age='+(tokens.refresh_token?2592000:0)+flags])
}
function verifyFailure(error){
  if(error.status===400||error.status===429)return problem(error.status,error.status===429?'Demasiados intentos. Espera un poco y vuelve a probar.':'El enlace no es válido o ya se utilizó. Pide uno nuevo desde la página de acceso.')
  return error
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  try{
    method(req,['GET','POST']); origin(req)
    const auth=(path,body)=>sb('/auth/v1/'+path,{method:'POST',body},process.env.SUPABASE_ANON_KEY)
    if(req.method==='GET'){
      const token_hash=req.query?.token_hash,type=req.query?.type
      if(typeof token_hash!=='string'||token_hash.length>512||!['signup','email','magiclink'].includes(type))throw problem(400,'El enlace está incompleto. Pide uno nuevo desde la página de acceso.')
      try{session(res,await auth('verify',{token_hash,type}))}catch(e){throw verifyFailure(e)}
      return res.redirect(303,'/aula.html')
    }
    const {action,email,code}=req.body||{}
    if(action==='logout'){const t=cookies(req).m_access;if(t)await sb('/auth/v1/logout?scope=local',{method:'POST'},process.env.SUPABASE_ANON_KEY,t);session(res)}
    else if(action==='delete'){const u=await user(req);await deleteBilling(u.id);await sb('/auth/v1/admin/users/'+u.id,{method:'DELETE'});session(res)}
    else if(action==='refresh'){const t=cookies(req).m_refresh;if(!t)throw problem(401,'Inicia sesión.');try{session(res,await auth('token?grant_type=refresh_token',{refresh_token:t}))}catch(e){if(e.status===503)throw problem(401,'Inicia sesión de nuevo.');throw e}}
    else {
      if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw problem(400,'Revisa el correo electrónico.')
      if(action==='send')await auth('otp',{email,create_user:true})
      else if(action==='verify'&&/^\d{6,10}$/.test(code)){try{session(res,await auth('verify',{email,token:code,type:'email'}))}catch(e){throw verifyFailure(e)}}
      else throw problem(400,'Revisa la acción y el código.')
    }
    res.json({ok:true})
  }catch(e){fail(res,e)}
}

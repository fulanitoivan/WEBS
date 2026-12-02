import {sb,fail,user,origin,cookies,problem,method} from '../lib/server.js'
import {deleteBilling} from '../lib/stripe.js'
function session(res,tokens={}){
  const flags='; HttpOnly; SameSite=Lax; Path=/'+(process.env.APP_URL?.startsWith('https:')?'; Secure':'')
  res.setHeader('Set-Cookie',['m_access='+(tokens.access_token||'')+'; Max-Age='+(tokens.expires_in||0)+flags,'m_refresh='+(tokens.refresh_token||'')+'; Max-Age='+(tokens.refresh_token?2592000:0)+flags])
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  try{
    method(req,['POST']); origin(req)
    const {action,email,code}=req.body||{}
    const auth=(path,body)=>sb('/auth/v1/'+path,{method:'POST',body},process.env.SUPABASE_ANON_KEY)
    if(action==='logout'){const t=cookies(req).m_access;if(t)await sb('/auth/v1/logout?scope=local',{method:'POST'},process.env.SUPABASE_ANON_KEY,t);session(res)}
    else if(action==='delete'){const u=await user(req);await deleteBilling(u.id);await sb('/auth/v1/admin/users/'+u.id,{method:'DELETE'});session(res)}
    else if(action==='refresh'){const t=cookies(req).m_refresh;if(!t)throw problem(401,'Inicia sesión.');try{session(res,await auth('token?grant_type=refresh_token',{refresh_token:t}))}catch(e){if(e.status===503)throw problem(401,'Inicia sesión de nuevo.');throw e}}
    else {
      if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw problem(400,'Revisa el correo electrónico.')
      if(action==='send')await auth('otp',{email,create_user:true})
      else if(action==='verify'&&/^\d{6,10}$/.test(code)){try{session(res,await auth('verify',{email,token:code,type:'email'}))}catch(e){if(e.status===503)throw problem(400,'No se pudo validar el código. Comprueba el último correo y vuelve a intentarlo.');throw e}}
      else throw problem(400,'Revisa la acción y el código.')
    }
    res.json({ok:true})
  }catch(e){fail(res,e)}
}

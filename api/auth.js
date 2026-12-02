import {createHash,randomBytes} from 'node:crypto'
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
      if(req.query?.callback==='google'){
        const code=req.query?.code,state=req.query?.state,expected=cookies(req).m_oauth_state,verifier=cookies(req).m_oauth_verifier
        if(typeof code!=='string'||code.length>2048||!state||state!==expected||!verifier)throw problem(400,'No se pudo validar el retorno de Google. Vuelve a intentarlo.')
        try{session(res,await auth('token?grant_type=pkce',{auth_code:code,code_verifier:verifier}))}catch(e){throw verifyFailure(e)}
        const flags='; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax'
        res.setHeader('Set-Cookie',[...res.headers['Set-Cookie'],'m_oauth_state='+flags,'m_oauth_verifier='+flags])
        return res.redirect(303,'/aula.html')
      }
      const token_hash=req.query?.token_hash,type=req.query?.type
      if(typeof token_hash!=='string'||token_hash.length>512||!['signup','email','magiclink'].includes(type))throw problem(400,'El enlace está incompleto. Vuelve a intentarlo desde la página de acceso.')
      try{session(res,await auth('verify',{token_hash,type}))}catch(e){throw verifyFailure(e)}
      return res.redirect(303,'/aula.html')
    }
    const {action,email}=req.body||{}
    if(action==='google'){
      if(!process.env.SUPABASE_URL||!process.env.APP_URL)throw problem(503,'Falta configurar SUPABASE_URL o APP_URL en Vercel.')
      const state=randomBytes(24).toString('base64url'),verifier=randomBytes(32).toString('base64url')
      const challenge=createHash('sha256').update(verifier).digest('base64url')
      const cookies=['m_oauth_state='+state+'; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax','m_oauth_verifier='+verifier+'; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax']
      const target=new URL('/auth/v1/authorize',process.env.SUPABASE_URL)
      target.searchParams.set('provider','google');target.searchParams.set('state',state);target.searchParams.set('redirect_to',new URL('/api/auth?callback=google',process.env.APP_URL).href)
      target.searchParams.set('code_challenge',challenge);target.searchParams.set('code_challenge_method','s256')
      res.setHeader('Set-Cookie',cookies)
      return res.json({url:target.href})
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

import test from 'node:test'
import assert from 'node:assert/strict'
import auth from '../api/auth.js'
import study from '../api/study.js'
function response(){return {code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},json(v){this.value=v},redirect(c,p){this.code=c;this.location=p}}}
test('Google OAuth usa el redirect público de la app y no necesita transporte de acceso secreto',async()=>{
 Object.assign(process.env,{APP_URL:'https://margen.example',SUPABASE_URL:'https://database.example',SUPABASE_ANON_KEY:'test'})
 const req={method:'POST',headers:{origin:process.env.APP_URL},body:{action:'google'}},res=response()
 await auth(req,res);const target=new URL(res.value.url)
 assert.equal(target.origin,process.env.SUPABASE_URL);assert.equal(target.pathname,'/auth/v1/authorize')
 assert.equal(target.searchParams.get('provider'),'google');assert.equal(target.searchParams.get('redirect_to'),'https://margen.example/aula.html')
})
test('Registro de correo y perfil conserva su aislamiento y origen comprobado',async t=>{
 Object.assign(process.env,{APP_URL:'https://margen.example',SUPABASE_URL:'https://database.example',SUPABASE_ANON_KEY:'test',SUPABASE_SERVICE_ROLE_KEY:'server-test'})
 const calls=[]
 t.mock.method(globalThis,'fetch',async(u,o)=>{
 calls.push([String(u),o]);const path=new URL(u).pathname
 const data=path.endsWith('/user')?{id:'00000000-0000-4000-8000-000000000001'}:path.endsWith('/profiles')?[]:{}
 return Response.json(data)
 })
 const req={method:'POST',headers:{origin:process.env.APP_URL},body:{action:'send',email:'estudiante@example.org'}},res=response()
 await auth(req,res);assert.equal(JSON.parse(calls.at(-1)[1].body).create_user,true)
 req.headers.cookie='m_access=access';req.body={action:'profile',data:{subjects:['Historia']},id:'otra-persona'}
 await study(req,res);const saved=JSON.parse(calls.at(-1)[1].body);assert.match(saved.id,/0001$/);assert.deepEqual(saved.data.subjects,['Historia'])
 req.headers.origin='https://externo.example';const count=calls.length;await study(req,res);assert.equal(res.code,403);assert.equal(calls.length,count)
})
test('Un callback de confirmación por enlace se cambia a cookie HttpOnly',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({access_token:'signed-access',refresh_token:'signed-refresh',expires_in:3600}))
 const req={method:'GET',headers:{origin:'https://margen.example'},query:{token_hash:'hashed-token',type:'signup'}},res=response()
 await auth(req,res);assert.match(res.headers['Set-Cookie'][0],/HttpOnly/);assert.equal(res.location,'/aula.html')
})

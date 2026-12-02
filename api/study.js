import {user,db,fail,method,problem} from '../lib/server.js'
import {profile,schedule,validDate} from '../lib/study.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 try{
 method(req,['POST','GET']);const {id}=await user(req), filter='user_id=eq.'+id
 const [row]=await db('profiles?id=eq.'+id+'&select=data')
 if(req.method==='GET'){
 const [tasks,last,usage,billing]=await Promise.all([db('tasks?'+filter+'&order=day,id'),db('messages?'+filter+'&select=subject,created_at&order=id.desc&limit=1'),db('usage?'+filter+'&day=eq.'+new Date().toISOString().slice(0,10)),db('billing?'+filter+'&select=status')])
 return res.json({profile:row?.data||null,tasks,last:last[0],used:usage[0]?.used||0,limit:['active','trialing'].includes(billing[0]?.status)?50:5})
 }
 const b=req.body||{}
 if(b.action==='profile'){await db('profiles?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{id,data:profile(b.data)}})}
 else if(b.action==='plan'&&row){const previous=await db('tasks?'+filter+'&done=eq.true&select=subject');await db('rpc/replace_plan',{method:'POST',body:{uid:id,sessions:schedule(row.data,undefined,previous)}})}
 else if(b.action==='task'&&Number.isSafeInteger(b.id)&&(typeof b.done==='boolean'||validDate(b.day))){
 const updated=await db('tasks?'+filter+'&id=eq.'+b.id,{method:'PATCH',headers:{Prefer:'return=representation'},body:typeof b.done==='boolean'?{done:b.done}:{day:b.day}});if(!updated.length)throw problem(404,'No se encontró la sesión.')
 }else throw problem(400,'Revisa los datos.')
 res.json({ok:true})
 }catch(e){fail(res,e)}
}

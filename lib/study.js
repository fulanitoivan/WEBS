import {problem} from './server.js'
const clean=(v,n=100)=>typeof v==='string'?v.trim().slice(0,n):''
const list=(v)=>Array.isArray(v)?[...new Set(v.map(x=>clean(x,65)).filter(Boolean))].slice(0,20):[]
export function validDate(v){return typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T12:00Z').toJSON()?.slice(0,10)===v}
export function profile(input={}){
 const subjects=list(input.subjects)
 if(!subjects.length)throw problem(400,'Añade al menos una asignatura.')
 const number=(v,min,max)=>Number.isFinite(Number(v))&&v!==''&&v!=null?Math.min(max,Math.max(min,Number(v))):null
 return {subjects,confidence:Object.fromEntries(subjects.map(s=>[s,number(input.confidence?.[s],1,5)??3])),language:input.language==='ca'?'ca':'es',interests:list(input.interests),region:clean(input.region),model:clean(input.model),modality:clean(input.modality),obligations:clean(input.obligations),habits:clean(input.habits),goal:number(input.goal,0,10),hours:number(input.hours,0.5,35)??3,exam:validDate(input.exam)?input.exam:''}
}
export function schedule(p,today=new Date().toISOString().slice(0,10),previous=[]){
 const first=Date.parse(today+'T12:00Z'), days=p.exam?Math.min(7,Math.max(0,Math.ceil((Date.parse(p.exam+'T12:00Z')-first)/86400000))):7
 const budget=Math.floor(p.hours*60*days/7), count=Math.min(days*3,Math.max(1,Math.floor(budget/30)))
 const scores=Object.fromEntries(p.subjects.map(s=>[s,previous.filter(t=>t.subject===s).length]))
 return Array.from({length:budget?count:0},(_,i)=>{
 const s=[...p.subjects].sort((a,b)=>(scores[a]+1)/(6-p.confidence[a])-(scores[b]+1)/(6-p.confidence[b]))[0];scores[s]++
 return {subject:s,day:new Date(first+Math.floor(i*days/count)*86400000).toISOString().slice(0,10),minutes:Math.max(1,Math.min(40,Math.floor(budget/count)-5))}
 })
}

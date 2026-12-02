import {marked} from 'marked'
import DOMPurify from 'dompurify'
import katex from 'katex'
import 'katex/dist/katex.min.css'
export const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export function rich(text){
 const maths=[]
 const md=text.replace(/(```[\s\S]*?```|`[^`\n]*`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g,(full,code,block,bracket,inline,dollar)=>{
 if(code)return code
 const n=maths.push(katex.renderToString(block||bracket||inline||dollar,{displayMode:!!(block||bracket),throwOnError:false,trust:false,maxSize:20,maxExpand:500}))
 return 'MARGENMATH'+n+'END'
 })
 return DOMPurify.sanitize(marked.parse(md),{ALLOWED_TAGS:['p','ul','ol','li','strong','em','blockquote','table','thead','tbody','th','tr','td','h1','h2','h3','h4','pre','code','br','hr','sup','sub'],ALLOWED_ATTR:[]}).replace(/MARGENMATH(\d+)END/g,(s,n)=>maths[Number(n)-1]||s)
}

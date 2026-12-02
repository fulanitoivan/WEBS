import {escape as e,rich} from './render.js'
const app=document.querySelector('#app'),nav=document.querySelector('#nav'),status=document.querySelector('#status')
let state={},draft={},step=0,mode='chat',subject='',ticket=0,email='',signed=false
const actions={chat:'Conversar',explain:'Explícamelo desde cero',solve:'Resuelve un ejercicio paso a paso',hint:'Dame una pista',outline:'Hazme un esquema',quiz:'Ponme a prueba',interest:'Usa mis intereses',correct:'Corrige mi respuesta',simpler:'Más sencillo',deeper:'Más profundo',example:'Otro ejemplo'}
const regions='Andalucía|Aragón|Asturias|Illes Balears|Canarias|Cantabria|Castilla-La Mancha|Castilla y León|Catalunya|Comunitat Valenciana|Extremadura|Galicia|La Rioja|Madrid|Murcia|Navarra|País Vasco|Ceuta|Melilla|Otra'.split('|')
const options=(xs,v)=>xs.map(x=>`<option ${x===v?'selected':''}>${e(x)}</option>`).join('')
const mascot=(m)=>`<img class="mascot" src="/mascota-${m}.svg" alt="Miga">`
const field=(label,name,value='',type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`
const btn=(a,t,cls='')=>`<button type="button" class="${cls}" data-action="${a}">${t}</button>`
let oldest,refresh
async function api(path,body,retry=true){
 const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined})
 if(r.status===401&&retry&&path!=='auth'){
 try{refresh??=api('auth',{action:'refresh'},false);await refresh}finally{refresh=null}
 return api(path,body,false)
 }
 const out=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(out.error||'No se pudo conectar con el aula.'),{status:r.status});return out
}
function login(){
 signed=false;nav.innerHTML='';app.innerHTML=`<section class="card">${mascot('bienvenida')}<h1>Tu aula de estudio</h1><p>Inicia sesión con una cuenta de Google.</p><button type="button" data-action="google">Continuar con Google</button><p><small>Usa una cuenta que puedas utilizar para tus estudios.</small></p></section>`
}
function prefs(){
 const p=draft
 const sections=[
 `<label>Comunidad autónoma<select name="region"><option value="">Sin indicar</option>${options(regions,p.region)}</select></label>`+field('Convocatoria o modelo','model',p.model)+field('Modalidad de Bachillerato','modality',p.modality),
 `<label>Asignaturas obligatorias y optativas<textarea required name="subjects" placeholder="Matemáticas II, Física, Lengua Castellana">${e(p.subjects?.join(', '))}</textarea></label><small>Separa los nombres por comas. Puedes añadir asignaturas de tu comunidad.</small>`,
 field('Fecha aproximada del examen','exam',p.exam,'date')+field('Objetivo de nota sobre 10','goal',p.goal,'number','min="0" max="10" step=".1"')+(p.subjects||[]).map((s,i)=>field('Confianza en '+e(s)+' (1 a 5)','conf'+i,p.confidence?.[s]??3,'number','min="1" max="5"')).join(''),
 field('Horas de estudio por semana','hours',p.hours??3,'number','min=".5" max="35" step=".5"')+field('Hábitos de estudio','habits',p.habits)+field('Trabajo, deporte u otras obligaciones','obligations',p.obligations)+field('Intereses, separados por comas','interests',p.interests?.join(', '))+`<small>Los intereses sirven para elegir ejemplos y analogías. El contenido de la asignatura se mantiene.</small><label>Idioma del tutor<select name="language"><option value="es">Español</option><option value="ca" ${p.language==='ca'?'selected':''}>Català</option></select></label>`
 ]
 app.innerHTML=`<section class="card">${mascot('bienvenida')}<small>Paso ${step+1} de 4</small><progress max="4" value="${step+1}"></progress><h1>${['Tu PAU','Tus asignaturas','Tu punto de partida','Tu semana'][step]}</h1><p>${step===1?'Elige al menos una para abrir tu espacio de estudio.':'Estos datos son opcionales. Puedes continuar y cambiarlos después.'}</p><form id="prefs">${sections[step]}<div class="actions">${step?btn('back','Atrás','chip'):''}<button>${step===3?'Guardar preferencias':'Continuar'}</button></div></form></section>`
}
function collect(){
 const v=Object.fromEntries(new FormData(document.querySelector('#prefs')))
 if('subjects'in v)v.subjects=v.subjects.split(',').map(s=>s.trim()).filter(Boolean)
 if('interests'in v)v.interests=v.interests.split(',').map(s=>s.trim()).filter(Boolean)
 if(step===2){v.confidence=Object.fromEntries(draft.subjects.map((s,i)=>[s,Number(v['conf'+i])||3]));Object.keys(v).filter(k=>/^conf\d/.test(k)).forEach(k=>delete v[k])}
 Object.assign(draft,v)
}
const subjectLink=s=>'<a class="button" href="#materia/'+encodeURIComponent(s)+'">'+e(s)+'</a>'
function dashboard(){
 const p=state.profile,next=state.tasks.find(t=>!t.done&&p.subjects.includes(t.subject)),s=next?.subject||[...p.subjects].sort((a,b)=>p.confidence[a]-p.confidence[b])[0],count=state.tasks.filter(t=>t.done).length
 app.innerHTML=`<h1>Tu mesa de estudio</h1><section class="card feature">${mascot(count?'logro':'concentracion')}<small>Siguiente sesión sugerida</small><h2>${e(s)}</h2><p>${next?e(next.day)+' · '+next.minutes+' minutos y 5 de descanso.':'Empieza con una duda o pide una pregunta de práctica.'}</p>${subjectLink(s)}</section><h2>Mis asignaturas</h2><div class="actions">${p.subjects.map(subjectLink).join('')}</div><div class="card"><h2>Mi actividad</h2><p>${count} sesiones completadas · ${state.used} de ${state.limit} consultas hoy (UTC).</p>${state.last&&p.subjects.includes(state.last.subject)?'<a href="#materia/'+encodeURIComponent(state.last.subject)+'">Retomar '+e(state.last.subject)+'</a>':'Tu última conversación aparecerá aquí.'}</div>`
}
function plan(){
 app.innerHTML=`<h1>Mi plan de estudio</h1><p>Propuesta para los próximos siete días, ajustada a tus horas y a la fecha del examen. Cada sesión incluye después cinco minutos de descanso.</p>${btn('plan',state.tasks.length?'Recalcular sesiones pendientes':'Crear mi plan')}${state.tasks.length?'':'<div class="card">'+mascot('ayuda')+'<h2>Tu semana empieza aquí</h2><p>Crea una propuesta y mueve las sesiones al día que te convenga.</p></div>'}${state.tasks.map(t=>`<article><h2>${e(t.subject)}</h2><p>${t.minutes} minutos · ${t.done?'Completada':'Pendiente'}</p><form class="row" data-task="${t.id}">${field('Día','day',t.day,'date','required')}<button>Guardar fecha</button><button type="button" class="chip" data-toggle="${t.id}">${t.done?'Volver a pendiente':'Marcar completada'}</button></form></article>`).join('')}`
}
async function account(n){
 const b=await api('billing?account=1');if(n!==ticket)return
 app.innerHTML=`<h1>Mi cuenta</h1><section class="card"><h2>Preferencias de estudio</h2><p>${e(state.profile.subjects.join(' · '))}</p><a class="button" href="#preferencias">Editar preferencias</a></section><section class="card"><h2>${b.paid?'Margen Plus':'Plan gratuito'}</h2><p>${state.limit} consultas diarias. Reinicio a las 00:00 UTC. Cada petición admitida para moderación y generación cuenta, aunque se interrumpa.</p><p>${b.available?e(b.priceLabel)+' · Renovación mensual. Puedes cancelar desde el portal de facturación.':'La contratación está pendiente de configuración.'} ${b.cancelAtPeriodEnd?'Cancelación prevista al final del periodo.':''}</p>${b.hasCustomer?btn('portal','Gestionar facturación'):''} ${b.available&&!b.paid?btn('checkout','Revisar suscripción en Stripe'):''}<p><small>Si eres menor, revisa el precio y la renovación con tu madre, padre o tutor antes de contratar.</small></p></section><div class="actions">${btn('logout','Cerrar sesión','chip')}${btn('delete','Eliminar cuenta y datos','danger')}</div>`
}
async function room(s,n){
 subject=s;mode='chat';const data=await api('chat?subject='+encodeURIComponent(s));if(n!==ticket)return
 oldest=data.messages[0]?.id;app.innerHTML=`<h1>${e(s)}</h1><p>Tutor de IA · <a href="#preferencias">${state.profile.language==='ca'?'Català':'Español'} · Cambiar idioma</a></p>${data.messages.length===80?btn('older','Ver mensajes anteriores','chip'):''}<div id="history">${data.messages.length?data.messages.map(m=>`<article><strong>${m.role==='user'?'Tú':'Tutor · IA'}</strong>${rich(m.content)}</article>`).join(''):'<div class="card">'+mascot('ayuda')+'<h2>¿Qué estás estudiando?</h2><p>Pega un ejercicio, pide una pista o empieza con una pregunta de práctica.</p></div>'}</div><form id="chat" class="card"><fieldset><legend>Qué quieres hacer</legend><div class="actions">${Object.entries(actions).map(([k,v])=>`<button type="button" class="chip" data-mode="${k}" aria-pressed="${k==='chat'}">${v}</button>`).join('')}</div></fieldset><label>Enunciado, respuesta o duda<textarea name="text" maxlength="4000" placeholder="Escribe aquí…"></textarea></label><p><small>Práctica orientativa generada por IA. Puede contener errores. Evita incluir datos personales.</small></p><button>Enviar al tutor</button></form>`
}
async function route(){
 const n=++ticket;status.textContent='';app.innerHTML='<p>Cargando tu aula…</p>'
 try{state=await api('study');if(n!==ticket)return;signed=true
 const page=location.hash.slice(1)||'inicio';nav.innerHTML=state.profile?[['inicio','Panel'],['plan','Plan'],['cuenta','Cuenta']].map(([k,v])=>`<a href="#${k}" ${page===k?'aria-current="page"':''}>${v}</a>`).join(''):''
 if(!state.profile||page==='preferencias'){draft=structuredClone(state.profile||{});step=0;prefs()}
 else if(page==='plan')plan();else if(page==='cuenta')await account(n);else if(page.startsWith('materia/')&&state.profile.subjects.includes(decodeURIComponent(page.slice(8))))await room(decodeURIComponent(page.slice(8)),n);else dashboard()
 }catch(err){if(n!==ticket)return;if(err.status===401)login();else{app.innerHTML='<h1>Aula en espera</h1><p>'+e(err.message)+'</p>'+btn('retry','Volver a intentar')}}
}
function home(){if(location.hash==='#inicio')return route();location.hash='inicio'}
async function busy(el,fn){
 if(el.disabled)return;el.disabled=true;status.textContent='Un momento…'
 try{await fn();if(status.textContent==='Un momento…')status.textContent=''}catch(err){status.textContent=err.message}finally{el.disabled=false}
}
app.addEventListener('submit',ev=>{ev.preventDefault();const f=ev.target,v=Object.fromEntries(new FormData(f));busy(ev.submitter,async()=>{

 if(f.id==='prefs'){collect();if(step<3){step++;prefs()}else{await api('study',{action:'profile',data:draft});await home()}}
 if(f.dataset.task){await api('study',{action:'task',id:Number(f.dataset.task),day:v.day});await route()}
 if(f.id==='chat'){const text=v.text.trim()||(mode==='chat'?'':actions[mode]);if(!text)throw new Error('Escribe una pregunta para continuar.');const n=ticket;const out=await api('chat',{action:mode,subject,text});if(n!==ticket)return;const h=document.querySelector('#history');h.querySelector('.card')?.remove();h.insertAdjacentHTML('beforeend','<article><strong>Tú</strong>'+rich(text)+'</article><article><strong>Tutor · IA</strong>'+rich(out.answer)+'</article>');f.reset();status.textContent='Respuesta guardada.'}
 })})
app.addEventListener('click',ev=>{const el=ev.target.closest('button');if(!el)return
 if(el.dataset.mode){mode=el.dataset.mode;app.querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x===el)));return}
 if(!el.dataset.action&&!el.dataset.toggle)return
 busy(el,async()=>{const a=el.dataset.action
 if(a==='older'){const n=ticket;const older=await api('chat?subject='+encodeURIComponent(subject)+'&before='+oldest);if(n!==ticket)return;oldest=older.messages[0]?.id;document.querySelector('#history').insertAdjacentHTML('afterbegin',older.messages.map(m=>'<article><strong>'+(m.role==='user'?'Tú':'Tutor · IA')+'</strong>'+rich(m.content)+'</article>').join(''));if(older.messages.length<80)el.remove()}
 if(a==='google'){const r=await api('auth',{action:'google'});location.assign(r.url)}
 if(a==='restart')login();if(a==='retry')await route();if(a==='back'){collect();step--;prefs()}
 if(a==='plan'){await api('study',{action:'plan'});await route();if(!state.tasks.length)status.textContent='Revisa la fecha del examen para planificar nuevas sesiones.'}
 if(el.dataset.toggle){const t=state.tasks.find(t=>t.id===Number(el.dataset.toggle));await api('study',{action:'task',id:t.id,done:!t.done});await route()}
 if(a==='checkout'||a==='portal'){const b=await api('billing',{action:a});location.assign(b.url)}
 if(a==='logout'||a==='delete'){if(a==='delete'&&!confirm('¿Eliminar definitivamente tu cuenta, historial y plan de estudio y cancelar tu suscripción?'))return;await api('auth',{action:a});location.assign('/')}
 })})
async function finishEmailLink(){
 const query=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.slice(1));
 const error=query.get('error_description')||hash.get('error_description');
 const accessToken=hash.get('access_token'),refreshToken=hash.get('refresh_token');
 if(accessToken&&refreshToken){status.textContent='Completando el acceso…';try{await api('auth',{action:'session',access_token:accessToken,refresh_token:refreshToken});history.replaceState(null,'','/aula.html');await route()}catch{history.replaceState(null,'','/aula.html');login();status.textContent='No se pudo completar el acceso con Google. Vuelve a intentarlo.'}return}
 const tokenHash=query.get('token_hash'),type=query.get('type');
 if(error){history.replaceState(null,'',location.pathname);login();status.textContent='El enlace no se pudo validar. Vuelve a pedir un correo desde el aula.';return}
 if(tokenHash&&type){status.textContent='Validando tu enlace…';try{await fetch('/api/auth?token_hash='+encodeURIComponent(tokenHash)+'&type='+encodeURIComponent(type),{redirect:'manual'});history.replaceState(null,'','/aula.html');await route()}catch{login();status.textContent='No se pudo validar el enlace. Pide uno nuevo desde el aula.'}return}
 if(hash.has('access_token')&&hash.has('refresh_token')){login();status.textContent='El acceso ha vuelto sin completarse. Comprueba que Google esté habilitado en Supabase y vuelve a intentarlo.'}
}
addEventListener('hashchange',route);if(location.search||location.hash)finishEmailLink();else route()

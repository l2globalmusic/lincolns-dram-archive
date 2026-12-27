'use strict'
;(()=>{
const $=id=>document.getElementById(id),form=$('gate'),field=$('password'),show=$('show'),msg=$('status'),enter=$('enter'),label=enter.querySelector('span')
const enc=new TextEncoder(),decoder=new TextDecoder(),timeout=1800000,root=new URL('./',location.href)
const view='293a5b0d669f7f16'
let active=false,locking=false,last=0,timer
function lock(){
 if(locking)return
 locking=true
 document.title='Lincoln’s Dram Archive'
 document.body.replaceChildren()
 document.body.className='closed'
 history.replaceState(null,'',root.href)
 location.reload()
}
function expire(){
 if(Date.now()-last>=timeout)lock()
 else timer=setTimeout(expire,timeout-(Date.now()-last)+50)
}
function touch(e){
 if(!active||!e.isTrusted)return
 if(Date.now()-last>=timeout)return lock()
 last=Date.now()
}
window.addEventListener('pagehide',()=>{if(active){document.body.replaceChildren();document.title='Lincoln’s Dram Archive'}})
window.addEventListener('pageshow',e=>{if(e.persisted&&active)lock()})
document.addEventListener('visibilitychange',()=>{if(active&&!document.hidden&&Date.now()-last>=timeout)lock()})
for(const ev of ['keydown','pointerdown','touchstart','wheel','scroll'])window.addEventListener(ev,touch,{passive:true,capture:true})
show.onclick=()=>{
 const on=field.type==='password'
 field.type=on?'text':'password';show.setAttribute('aria-pressed',String(on));show.setAttribute('aria-label',on?'Hide password':'Show password')
 field.focus()
}
async function download(f){
 const r=await fetch(new URL(f,root),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
 if(!r.ok)throw Error('Download')
 return new Uint8Array(await r.arrayBuffer())
}
async function decrypt(key,data,id){
 return crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:enc.encode(id)},key,data.subarray(12))
}
async function start(doc,key){
 active=true;last=Date.now();timer=setTimeout(expire,timeout+50)
 const sheet=document.createElement('style');sheet.textContent=doc.css;document.head.append(sheet)
 const assets=new Map()
 async function image(p){
  const f=p.replace(/^\.\//,'')
  if(f==='icon.png')return './icon.png'
  const token=doc.images[f]
  if(!token||!/^[a-f0-9]{32}$/.test(token))throw Error('Image unavailable')
  if(!assets.has(f))assets.set(f,(async()=>{
   const bytes=await download('media/'+token+'.bin')
   const img=await decrypt(key,bytes,f)
   return URL.createObjectURL(new Blob([img],{type:'image/webp'}))
  })().catch(e=>{assets.delete(f);throw e}))
  return assets.get(f)
 }
 const seen=new WeakSet()
 async function load(el){
  if(!el.isConnected)return
  el.loading='eager'
  try{const src=await image(el.dataset.asset)
   if(el.isConnected)el.src=src
  }catch(e){
   if(!el.isConnected)return
   if(!el.dataset.retried){el.dataset.retried='1';setTimeout(()=>load(el),1100)}
   else el.alt=el.alt||'Image unavailable'
  }
 }
 const lazy=new IntersectionObserver(entries=>{
  for(let e of entries)if(e.isIntersecting){lazy.unobserve(e.target);load(e.target)}
 },{rootMargin:'480px'})
 function visit(el,added){
  if(!added){lazy.unobserve(el);return}
  if(seen.has(el))return
  seen.add(el)
  if(el.loading==='lazy')lazy.observe(el)
  else load(el)
 }
 function scan(node,added){
  if(node.nodeType!==1)return
  if(node.matches('img[data-asset]'))visit(node,added)
  for(const el of node.querySelectorAll('img[data-asset]'))visit(el,added)
 }
 const observer=new MutationObserver(changes=>{
  for(let change of changes){
   for(let el of change.removedNodes)scan(el,false)
   for(let el of change.addedNodes)scan(el,true)
  }
 })
 observer.observe(document.body,{subtree:true,childList:true})
 const code=URL.createObjectURL(new Blob([doc.code],{type:'text/javascript'}))
 const run=(await import(code)).default
 URL.revokeObjectURL(code)
 let controller
 function render(){
  if(controller)controller.abort()
  controller=new AbortController()
  document.body.className=''
  document.body.innerHTML=doc.html
  run({signal:controller.signal,lock,render})
 }
 render()
}
form.onsubmit=async ev=>{
 ev.preventDefault()
 if(enter.disabled||active)return
 if(!window.isSecureContext||!window.crypto?.subtle){msg.textContent='Open the secure HTTPS link in your browser.';return}
 enter.disabled=true;label.textContent='Unlocking…';msg.textContent='';field.setAttribute('aria-invalid','false')
 try{
  const material=await crypto.subtle.importKey('raw',enc.encode(field.value.trim()),'PBKDF2',false,['deriveKey'])
  field.value='';field.type='password';show.setAttribute('aria-pressed','false');show.setAttribute('aria-label','Show password')
  const data=await download('collection-'+view+'.bin')
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:data.subarray(0,16),iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt'])
  let body
  try{body=await decrypt(key,data.subarray(16),'collection/'+view)}
  catch(e){msg.textContent='Incorrect password. Please try again.';field.setAttribute('aria-invalid','true');field.focus();return}
  await start(JSON.parse(decoder.decode(body)),key)
 }catch(err){
  if(active){document.body.className='closed';document.body.replaceChildren();const b=document.createElement('button');b.textContent='Please reload the archive';b.onclick=lock;document.body.appendChild(b)}
  else msg.textContent='Could not load the collection. Please refresh and retry.'
 }finally{label.textContent='Unlock collection';enter.disabled=false}
}
})()

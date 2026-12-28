const $ = selector=>document.querySelector(selector)
const login=$('#sign-in'), form=$('#compose'), message=$('#message'), library=$('#library')
const {kind,category,title,body}=form.elements
const setupForm=$('#setup-form'), setupMessage=$('#setup-form output')
let current, dirty=false, setupDirty=false, setupVersion
function showSetup(data) {
  setupVersion=data.updated
  setupForm.elements.software.value=data.software
  setupForm.elements.gear.value=data.gear
  setupDirty=false
}

function signedIn(value) {
  login.hidden=value
  form.hidden=library.hidden=$('#setup').hidden=$('#logout').hidden=!value
  if (!value) login.elements.username.focus()
}
async function send(action,data={}) {
  const response=await fetch('/api/content/',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,action})
  })
  const payload=await response.json()
  if (response.status===401) signedIn(false)
  if (!response.ok) throw Object.assign(Error(payload.error),{status:response.status})
  return payload
}
let busy=false
async function perform(fn,output=message) {
  if (busy) return
  busy=true
  output.textContent=''
  for (const el of document.querySelectorAll('button')) el.disabled=true
  try {await fn()}
  catch(error){(login.hidden?output:message).textContent=error.message || 'Could not connect. Try again.'}
  finally {
    busy=false
    for (const el of document.querySelectorAll('button')) el.disabled=false
  }
}
function format() {
  $('#desk-title').textContent=(current?'Edit ':'New ')+(kind.value==='read'?'article':'project')
  category.hidden=kind.value!=='project'
  body.placeholder=category.hidden?'Tell your story…':'What did you build?'
  const words=body.value.trim().match(/\S+/g)?.length || 0
  $('#length').textContent=words+' word'+(words===1?'':'s')+' · '+Math.max(1,Math.ceil(words/220))+' min read'
}
function edit(entry) {
  current=entry
  dirty=false
  form.reset()
  if(entry) {
    kind.value=entry.kind
    title.value=entry.title
    body.value=entry.body
    category.value=entry.category||'Other'
  }
  kind.disabled=!!entry
  $('#new-entry').hidden=!entry
  $('#withdraw').hidden=!entry?.published
  $('#publish').textContent=entry?.published?'Update':'Publish'
  format()
  title.focus()
}
function discard() { return !dirty || confirm('Discard your unsaved changes?') }
async function refresh() {
  const {entries,setup}=await send('library')
  if (!setupDirty) showSetup(setup)
  signedIn(true)
  library.hidden=!entries.length
  $('section#library div').replaceChildren(...entries.map(entry=>{
    const el=document.createElement('button')
    const label=document.createElement('span')
    label.textContent=(entry.kind==='read'?'Article':'Project')+(entry.published?'':' · Unpublished')
    el.append(entry.title,label)
    el.onclick=()=>perform(async()=>{
      if (discard()) edit((await send('get',{slug:entry.slug})).entry)
    })
    return el
  }))
}
login.onsubmit=e=>{
  e.preventDefault()
  perform(async()=>{
    await send('login',Object.fromEntries(new FormData(login)))
    login.reset()
    await refresh()
    format()
  })
}
$('#logout').onclick=()=>perform(async()=>{
  if ((dirty || setupDirty) && !confirm('Discard your unsaved changes?')) return
  await send('logout')
  setupDirty=false
  setupForm.reset()
  setupMessage.textContent=''
  $('#setup').open=false
  edit()
  $('#library div').replaceChildren()
  signedIn(false)
})
setupForm.oninput=()=>{setupDirty=true;setupMessage.textContent=''}
setupForm.onsubmit=e=>{
  e.preventDefault()
  perform(async()=>{
    const {software,gear}=setupForm.elements
    software.readOnly=gear.readOnly=true
    try {
      const {setup}=await send('save-setup',{software:software.value,gear:gear.value,updated:setupVersion})
      showSetup(setup)
      setupMessage.textContent='Saved.'
    } finally { software.readOnly=gear.readOnly=false }
  },setupMessage)
}
form.oninput=()=>{dirty=true;format()}
title.onkeydown=e=>{if (e.key==='Enter') {e.preventDefault();body.focus()}}
$('#new-entry').onclick=()=>{if(discard()){edit();message.textContent=''}}
form.onsubmit=e=>{
  e.preventDefault()
  perform(async()=>{
    title.readOnly=body.readOnly=true
    let result
    try {
      result=await send('publish',{kind:kind.value,title:title.value,body:body.value,category:category.value,
        slug:current?.slug,updated:current?.updated})
    } finally { title.readOnly=body.readOnly=false }
    edit()
    const link=document.createElement('a')
    link.href=result.href
    link.textContent='View on site ↗'
    link.target='_blank'
    link.rel='noopener'
    message.replaceChildren('Published. ',link)
    await refresh()
  })
}
$('#withdraw').onclick=()=>perform(async()=>{
  if (!confirm('Remove this entry from the public site? It will stay in your library.')) return
  await send('unpublish',{slug:current.slug,updated:current.updated})
  edit()
  message.textContent='Unpublished.'
  await refresh()
})
window.addEventListener('beforeunload',event=>{if(dirty || setupDirty){event.preventDefault();event.returnValue=true}})
signedIn(false)
format()
perform(async()=>{
  try { await refresh() } catch(error) {
    if (![401,503].includes(error.status)) throw error
  }
})

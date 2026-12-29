import '/scroll.js'
import {gameEditor} from './games.js'
const $ = selector=>document.querySelector(selector)
const login=$('#sign-in'), form=$('#compose'), message=$('#message'), library=$('#library')
const {kind,category,title,body}=form.elements
const setupForm=$('#setup-form'), setupMessage=$('#setup-form output')
let current, dirty=false, setupDirty=false, setupVersion
const games=gameEditor($('#games-form'),(data,output,saved)=>perform(async()=>{
  const fields=$('#game-fields')
  fields.inert=true
  try {saved((await send('save-games',data)).games.updated)} finally {fields.inert=false}
},output))
let view='library'
function displayDesk() {
  const active=login.hidden
  $('#desk-nav').hidden=$('#logout').hidden=!active
  form.hidden=!active || view!=='compose'
  library.hidden=!active || view!=='library'
  $('#setup').hidden=$('#game-editor').hidden=!active || view!=='personal'
  for (const button of $('#desk-nav').children) {
    if (button.dataset.view===view) button.setAttribute('aria-current','page')
    else button.removeAttribute('aria-current')
  }
  $('#desk-nav [data-view=compose]').textContent=current?'Edit entry':dirty?'Draft':'New entry'
}
$('#desk-nav').onclick=event=>{
  const tab=event.target.closest('button[data-view]')
  if (!tab) return
  view=tab.dataset.view
  message.textContent=''
  displayDesk()
}
function showSetup(data) {
  setupVersion=data.updated
  setupForm.elements.software.value=data.software
  setupForm.elements.gear.value=data.gear
  setupDirty=false
}

function signedIn(value) {
  login.hidden=value
  displayDesk()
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
  body.placeholder=category.hidden?'Write your article in Markdown…':'Describe your project in Markdown…'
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
  $('#delete-entry').hidden=!entry
  $('#publish').textContent=entry?.published?'Update':'Publish'
  format()
  if (entry) view='compose'
  displayDesk()
  if (!form.hidden) title.focus()
}
function discard() { return !dirty || confirm('Discard your unsaved changes?') }
async function refresh() {
  const {entries,setup,games:collection}=await send('library')
  if (!setupDirty) showSetup(setup)
  if (!games.dirty) games.load(collection)
  signedIn(true)
  if (!entries.length) {
    $('#library div').textContent='Your published and unpublished entries will appear here.'
    return
  }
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
  if ((dirty || setupDirty || games.dirty) && !confirm('Discard your unsaved changes?')) return
  await send('logout')
  setupDirty=false
  setupForm.reset()
  setupMessage.textContent=''
  $('#setup').open=false
  $('#game-editor').open=false
  games.load({items:[],updated:0})
  view='library'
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
$('#import-md').onchange=event=>perform(async()=>{
  const input=event.target, file=input.files[0]
  input.value=''
  if (!file) return
  if (file.size>240000) throw Error('Use a Markdown file under 60,000 characters.')
  const source=(await file.text()).replaceAll('\r\n','\n').replace(/^\uFEFF/,'')
  const heading=/^#\s+([^\n]+)\n/.exec(source)
  const content=(heading?source.slice(heading[0].length):source).trim()
  if (content.length>60000) throw Error('Use a Markdown file under 60,000 characters.')
  if ((title.value || body.value) && !confirm('Replace this draft with the Markdown file?')) return
  title.value=(heading?.[1] || file.name.replace(/\.(md|markdown)$/i,'')).slice(0,140)
  body.value=content
  dirty=true
  format()
})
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
    link.textContent='View on site'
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
window.addEventListener('beforeunload',event=>{if(dirty || setupDirty || games.dirty){event.preventDefault();event.returnValue=true}})
$('#delete-entry').onclick=()=>perform(async()=>{
  if (!current || !confirm('Permanently delete “'+current.title+'” from your site and library?')) return
  await send('delete',{slug:current.slug,updated:current.updated})
  view='library'
  edit()
  message.textContent='Deleted.'
  await refresh()
})
signedIn(false)
format()
perform(async()=>{
  try { await refresh() } catch(error) {
    if (![401,503].includes(error.status)) throw error
  }
})

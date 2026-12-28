const fields=[
  ['title','Title',140],['status','Status'],['studio','Studio',120],['genre','Genre',120],
  ['short','Homepage caption',140],['description','Description',600],
  ['url','Website',2048],['cover','Cover image URL',2048]
]

export function gameEditor(form,save) {
  const list=form.querySelector('#game-fields'), output=form.querySelector('output')
  let version=0, dirty=false
  function add(game) {
    const details=document.createElement('details'), summary=document.createElement('summary')
    const inputs=document.createElement('div')
    inputs.className='game-inputs'
    summary.textContent=game.title || 'New game'
    details.append(summary,inputs)
    for (const [name,caption,limit] of fields) {
      const label=document.createElement('label')
      const input=document.createElement(name==='status'?'select':name==='description'?'textarea':'input')
      input.name=name
      if (name==='status') {
        for (const status of ['Playing','Finished','Paused']) input.add(new Option(status,status))
      } else {
        input.maxLength=limit
        input.required=name==='title'
        if (['url','cover'].includes(name)) input.type='url'
      }
      input.value=game[name] || (name==='status'?'Playing':'')
      if (name==='title') input.oninput=()=>{summary.textContent=input.value.trim() || 'New game'}
      input.addEventListener('invalid',()=>{details.open=true})
      label.append(caption,input)
      inputs.append(label)
    }
    const remove=document.createElement('button')
    remove.type='button'
    remove.textContent='Remove game'
    remove.onclick=()=>{details.remove();dirty=true;output.textContent='Save games to apply your changes.'}
    inputs.append(remove)
    list.append(details)
    return details
  }
  function load(collection) {
    version=collection.updated
    list.replaceChildren()
    collection.items.forEach(add)
    dirty=false
  }
  form.oninput=()=>{dirty=true;output.textContent=''}
  form.querySelector('#add-game').onclick=()=>{
    const details=add({})
    details.open=true
    details.querySelector('input').focus()
    dirty=true
  }
  form.onsubmit=event=>{
    event.preventDefault()
    const items=[...list.children].map(row=>Object.fromEntries([...row.querySelectorAll('[name]')].map(field=>[field.name,field.value])))
    save({items,updated:version},output,updated=>{version=updated;dirty=false;output.textContent='Games saved.'})
  }
  return {load,get dirty(){return dirty}}
}

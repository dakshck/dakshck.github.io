import {JSDOM} from 'jsdom'
import {writeFile} from 'node:fs/promises'
const today = new Date().toISOString().slice(0,10)
const from = today.slice(0,4)+'-01-01'
const response = await fetch('https://github.com/users/dakshck/contributions?from='+from+'&to='+today,{signal:AbortSignal.timeout(20000)})
if(!response.ok) throw new Error('GitHub calendar HTTP '+response.status)
const doc = new JSDOM(await response.text()).window.document
const labels = new Map([...doc.querySelectorAll('tool-tip[for]')].map(item=>[item.getAttribute('for'),item.textContent.trim()]))
const days = [...doc.querySelectorAll('td[data-date]')].filter(cell=>cell.dataset.date<=today && cell.dataset.date>=from).map(cell=>{
  const match = /^(No|[\d,]+) contributions? on/i.exec(labels.get(cell.id)||'')
  if(!match) throw new Error('Unrecognized contribution label')
  return {date:cell.dataset.date,count:match[1]==='No'?0:Number(match[1].replaceAll(',','')),level:Number(cell.dataset.level)}
}).sort((a,b)=>a.date.localeCompare(b.date))
if(days.length!==1+Math.round((Date.parse(today)-Date.parse(from))/86400000) || new Set(days.map(x=>x.date)).size!==days.length) throw new Error('Incomplete contribution calendar')
await writeFile('content/calendar.json',JSON.stringify({captured:today,days}))
console.log(days.length+' days, '+days.reduce((s,x)=>s+x.count,0)+' contributions through '+today)

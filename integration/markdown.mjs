import MarkdownIt from 'markdown-it'
import mark from 'markdown-it-mark'
import footnote from 'markdown-it-footnote'
import tasks from 'markdown-it-task-lists'
import highlight from 'highlight.js/lib/common'
import powershell from 'highlight.js/lib/languages/powershell'
import sanitizeHtml from 'sanitize-html'

highlight.registerLanguage('powershell',powershell)
export const md=new MarkdownIt({html:true,breaks:true}).use(mark).use(footnote).use(tasks)
md.validateLink=link=>/^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(link)
const escape=md.utils.escapeHtml

md.renderer.rules.fence=(tokens,index)=>{
  const {info,content}=tokens[index]
  const language=info.trim().split(/\s+/)[0].toLowerCase()
  const labeled=/^[a-z0-9+#-]{1,32}$/.test(language)
  const colored=labeled && content.length<=32768 && highlight.getLanguage(language)
  const code=colored?highlight.highlight(content,{language,ignoreIllegals:true}).value:escape(content)
  return '<pre'+(labeled?' data-language="'+language+'"':'')+'><code'+
    (labeled?' class="language-'+language+'"':'')+'>'+code+'</code></pre>\n'
}

// A callout is a blockquote whose first line names its type and optional title.
// Matching opening/closing tokens also handles callouts nested inside each other.
md.core.ruler.before('inline','callouts',state=>{
  const quotes=[]
  const tokens=state.tokens
  for (const [i,token] of tokens.entries()) {
    if (token.type==='blockquote_close') {
      const opener=quotes.pop()
      if (opener?.meta?.callout) token.tag=opener.tag
      continue
    }
    if (token.type!=='blockquote_open') continue
    quotes.push(token)
    const lead=tokens[i+2]
    if (tokens[i+1]?.type!=='paragraph_open' || lead?.type!=='inline') continue
    const marker=/^\[!([a-z][a-z\d-]{0,31})\]([+-])?(?:[ \t]+([^\n]*))?(?:\n|$)/i.exec(lead.content)
    if (!marker) continue
    const [,kind,fold,title]=marker
    token.meta={callout:true,kind:kind.toLowerCase(),title:title?.trim()||kind,fold}
    token.tag=fold?'details':'aside'
    lead.content=lead.content.slice(marker[0].length)
    if (!lead.content) {
      tokens[i+1].hidden=true
      tokens[i+3].hidden=true
    }
  }
})
md.renderer.rules.blockquote_open=(tokens,index)=>{
  const {meta,tag}=tokens[index]
  if (!meta?.callout) return '<blockquote>\n'
  const heading=meta.fold?'summary':'strong'
  return '<'+tag+' class="story-callout" data-kind="'+meta.kind+'"'+(meta.fold==='+'?' open':'')+'><'+heading+'>'+
    escape(meta.title)+'</'+heading+'>\n'
}

// Extend the ordinary ==mark== syntax without interpreting fenced or inline code.
md.core.ruler.after('inline','ink-marks',state=>{
  for (const block of state.tokens) {
    const tokens=block.children || []
    for (const [i,token] of tokens.entries()) {
      const next=tokens[i+1]
      if (token.type!=='mark_open' || next?.type!=='text') continue
      const prefix=/^(red|green):[ \t]*/i.exec(next.content)
      if (!prefix) continue
      token.attrSet('class','ink-'+prefix[1].toLowerCase())
      next.content=next.content.slice(prefix[0].length)
    }
  }
})

// Consume note comments during inline parsing so code spans/fences stay literal.
md.inline.ruler.before('text','note-comment',state=>{
  if (!state.src.startsWith('%%',state.pos)) return false
  const end=state.src.indexOf('%%',state.pos+2)
  if (end<0 || end+2>state.posMax) return false
  state.pos=end+2
  return true
})

const formatting={
  allowedTags:['p','h2','h3','h4','h5','h6','br','hr','a','b','strong','em','i','mark','s','del','u','kbd','sub','sup',
    'ul','ol','li','img','code','pre','span','blockquote','details','summary','aside','section','input','progress','table','thead','tbody','tr','td','th'],
  allowedAttributes:{a:['href'],img:['src','alt','loading','referrerpolicy'],pre:['data-language'],ol:['start'],details:['open','data-kind'],aside:['data-kind'],li:['id'],sup:['id'],
    input:['type','checked','disabled'],progress:['value','max'],th:['style','colspan','rowspan'],td:['style','colspan','rowspan']},
  allowedClasses:{mark:['ink-red','ink-green'],aside:['story-callout'],details:['story-callout'],code:['language-*'],span:['hljs-*'],
    ul:['contains-task-list'],li:['task-list-item','footnote-item'],section:['footnotes'],sup:['footnote-ref']},
  allowedStyles:{'*':{'text-align':[/^(?:left|right|center)$/]}},
  allowedSchemes:['http','https','mailto'],allowProtocolRelative:false,
  allowedSchemesByTag:{img:['https']},
  transformTags:{
    img:(_tag,attrs)=>({tagName:'img',attribs:{...attrs,loading:'lazy',referrerpolicy:'no-referrer'}}),
    h1:'h2',
    input:(_tag,attrs)=>({tagName:'input',attribs:{type:'checkbox',disabled:'disabled',...('checked' in attrs?{checked:'checked'}:{})}})
  }
}
export function render(body) {
  return sanitizeHtml(md.render(body),formatting)
}

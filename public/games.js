const escape=value=>String(value || '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
function link(game,label) {
  return game.url?'<a href="'+escape(game.url)+'">'+label+' <span aria-hidden="true">↗</span></a>':label
}
export function gameShelf(items,compact) {
  if (compact) return items.filter(game=>game.status==='Finished').slice(0,2).map(game=>
    '<article class="game-card"><div class="game-info"><h4>'+link(game,escape(game.title))+'</h4>'+
    (game.short?'<p>'+escape(game.short)+'</p>':'')+'</div></article>').join('')
  const cards=[], rows=[]
  for (const game of items) {
    const title=link(game,escape(game.title))
    const meta=[game.status,game.studio,game.genre].filter(Boolean).map(escape).join(' · ')
    const description=game.description?'<p>'+escape(game.description)+'</p>':''
    if (game.cover) {
      cards.push('<article><span class="game-cover"><img src="'+escape(game.cover)+'" width="460" height="215" alt="" loading="lazy" decoding="async"></span><h3>'+title+'</h3><p>'+meta+'</p>'+description+'</article>')
    } else {
      rows.push('<li><div>'+title+description+'</div><small>'+meta+'</small></li>')
    }
  }
  return (cards.length?'<div class="game-library">'+cards.join('')+'</div>':'')+
    (rows.length?'<ul class="playing-list">'+rows.join('')+'</ul>':'')
}

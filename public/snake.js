// Five-row glyphs leave a full calendar pixel clear above and below the text.
const letters = {
  G:[15,16,23,17,15], A:[14,17,31,17,17], M:[17,27,21,17,17],
  E:[15,8,14,8,15], O:[14,17,17,17,14], V:[17,17,17,10,4],
  R:[30,17,30,18,17], Y:[17,10,4,4,4], U:[17,17,17,17,14],
  W:[17,17,21,27,17], I:[31,4,4,4,31], N:[17,25,21,19,17]
}
function finishBoard(board, won) {
  const words = won ? ['YOU','WIN'] : ['GAME','OVER']
  const stacked = board.clientWidth < 480
  const width = stacked ? 24 : 48
  const height = stacked ? 13 : 7
  const pixels = Array.from({length:width*height},()=>document.createElement('i'))
  const wordWidth = won ? 17 : 22
  const gap = 2
  const margin = Math.floor((width-wordWidth*(stacked?1:2)-(stacked?0:gap))/2)
  words.forEach((word,line)=>{
    let left = margin + (stacked ? 0 : line*(wordWidth+gap))
    const top = 1 + (stacked ? line*6 : 0)
    for (const glyph of word) {
      const size = glyph==='E' ? 4 : 5
      letters[glyph].forEach((bits,row)=>{
        for(let x=0;x<size;x++) if(bits & (1<<(size-x-1))) {
          pixels[(top+row)*width+left+x].className='letter'
        }
      })
      left += size+1
    }
  })
  const message=document.createElement('div')
  message.className=stacked?'pixel-message stacked':'pixel-message'
  message.style.setProperty('--letters',width)
  message.style.setProperty('--lines',height)
  message.append(...pixels)
  board.replaceChildren(message)
}

// Rust owns movement and scoring. This view maps the latest calendar columns to the board.
export function setupSnake() {
  const toggle = document.querySelector('.snake-toggle')
  if (!toggle) return
  const calendar = document.querySelector('#calendar-app')
  const stage = document.querySelector('#snake-stage')
  const heading = document.querySelector('#calendar-title')
  const calendarTitle = heading.textContent
  const board = stage.querySelector('.snake-board')
  const keys = stage.querySelector('.snake-pad')
  const score = stage.querySelector('output')
  const hint = stage.querySelector('.snake-hint')
  const action = document.querySelector('.snake-action')
  const controller = new AbortController()
  const on = (el, event, fn) => el.addEventListener(event, fn, {signal:controller.signal})
  let game, cells, timer, state, touch, trail = [], best = 0
  try { best = Number(localStorage.getItem('journal.snake.best')) || 0 } catch {}
  const directions = {ArrowRight:0, ArrowDown:1, ArrowLeft:2, ArrowUp:3, d:0, s:1, a:2, w:3}

  function updateState(value) {
    state = value
    clearTimeout(timer)
    action.textContent = {ready:'start', playing:'pause', paused:'resume', lost:'try again', won:'play again'}[value]
    const touchControls = matchMedia('(pointer:coarse),(max-width:600px)').matches
    hint.textContent = {
      ready:touchControls?'Swipe to steer':'Arrow keys or WASD to steer',
      playing:'',
      paused:'Paused', lost:'Game over', won:'Board cleared'
    }[value]
    stage.dataset.phase = state
    board.dataset.phase = state
    updateScore()
    if (value === 'lost' || value === 'won') finishBoard(board,value==='won')
    if (value === 'playing') schedule()
  }
  function render() {
    const next = game.trail()
    for (const i of trail) cells[i].className = cells[i].dataset.points ? 'collected' : ''
    trail = next
    for (const i of next) cells[i].className = 'segment'
    cells[next[next.length-1]].classList.add('tail')
    const head = cells[next[0]]
    head.classList.add('snake-head')
    head.style.setProperty('--turn', game.direction() * 90 + 'deg')
    updateScore()
  }
  function updateScore() {
    const total = game.points()
    if (total > best) {
      best = total
      try { localStorage.setItem('journal.snake.best', String(total)) } catch {}
    }
    const text = state==='ready' ? 'Ready' : total + ' XP  /  Best ' + best
    if (score.textContent !== text) score.textContent = text
  }

  // The board is a transparent layer over the actual day buttons.
  function align() {
    const scroll = calendar.querySelector('.calendar-scroll')
    const grid = scroll.querySelector('.calendar-days')
    scroll.scrollLeft = 0
    const style = getComputedStyle(grid)
    const gap = parseFloat(style.columnGap)
    const cell = parseFloat(style.gridAutoColumns)
    const inner = scroll.clientWidth - parseFloat(style.paddingRight) - parseFloat(style.paddingLeft)
    const columns = Math.floor((inner + gap) / (cell + gap))
    if (board.parentElement!==grid) {
      grid.append(board)
    }
    return columns
  }
  function reset() {
    game?.free()
    const width = Math.max(8,align())
    const days = Array.from(calendar.querySelectorAll('.heat-cell'))
    const end = Number(days.at(-1)?.style.gridColumnStart || 0)
    const food = new Uint32Array(width*7)
    for (const day of days) {
      const x = width - end + Number(day.style.gridColumnStart) - 1
      if (x >= 0) food[x + (Number(day.style.gridRowStart)-1)*width] = Number(day.dataset.count)
    }
    game = new window.wasmBindings.CalendarSnake(food)
    trail = []
    board.style.setProperty('--columns', width)
    cells = Array.from(game.fruit(), (points,cellsIndex) => {
      const cell = document.createElement('i')
      if (points) {
        cell.className = 'fruit'
        cell.dataset.points = points
        if(!food[cellsIndex]) cell.classList.add('fallback')
      }
      return cell
    })
    board.replaceChildren(...cells)
    render()
    updateState('ready')
  }
  function schedule() {
    timer = setTimeout(() => {
      const result = game.advance()
      render()
      if (result) updateState(result === 1 ? 'lost' : 'won')
      else schedule()
    }, Math.max(115, 238 - (trail.length-3)*7))
  }
  function playPause() {
    if (state === 'lost' || state === 'won') reset()
    updateState(state === 'playing' ? 'paused' : 'playing')
  }
  function steer(dir) {
    if (state === 'won' || state === 'lost') return
    game.steer(dir)
    if (state !== 'playing') updateState('playing')
  }
  function pause() {
    if (state === 'playing') updateState('paused')
  }
  function close() {
    clearTimeout(timer)
    state = null
    game?.free()
    game = null
    stage.hidden = true
    stage.append(board)
    action.hidden = true
    heading.textContent = calendarTitle
    calendar.classList.remove('playing-snake')
    calendar.querySelector('.calendar-scroll').scrollLeft = 0
    toggle.setAttribute('aria-pressed','false')
    toggle.querySelector('span').textContent = 'snake'
  }
  function ready() {
    if (window.wasmBindings?.CalendarSnake) toggle.hidden = false
  }
  ready()
  on(window, 'TrunkApplicationStarted', ready)
  on(toggle,'click', () => {
    if (game) return close()
    calendar.classList.add('playing-snake')
    calendar.querySelector('.calendar-tooltip').hidden=true
    stage.hidden = false
    toggle.setAttribute('aria-pressed','true')
    toggle.querySelector('span').textContent = 'exit'
    action.hidden = false
    heading.textContent = 'Contribution snake'
    reset()
    board.focus({preventScroll:true})
  })
  on(action,'click',()=>{ playPause();board.focus({preventScroll:true}) })
  on(keys,'click', e => {
    const button = e.target.closest('[data-dir]')
    if (button) steer(Number(button.dataset.dir))
  })
  on(stage.closest('.contribution'),'keydown', e => {
    if (!game) return
    if (e.altKey || e.metaKey || e.ctrlKey) return
    if (e.key === 'Escape') { close(); toggle.focus(); return }
    if (Object.hasOwn(directions,e.key)) {
      e.preventDefault()
      steer(directions[e.key])
    } else if (e.target === board && [' ', 'Enter'].includes(e.key)) {
      e.preventDefault()
      if (!e.repeat) playPause()
    }
  })
  on(board,'pointerdown',e=>{
    touch = [e.clientX,e.clientY]
    board.setPointerCapture(e.pointerId)
  })
  on(board,'pointerup',e=>{
    if (!touch) return
    const x = e.clientX-touch[0], y = e.clientY-touch[1]
    touch = null
    if (Math.max(Math.abs(x),Math.abs(y)) < 10) return playPause()
    steer(Math.abs(x) > Math.abs(y) ? (x>0?0:2) : (y>0?1:3))
  })
  on(board,'pointercancel',()=>{touch=null})
  on(window,'blur',pause)
  on(document,'visibilitychange',()=>{if(document.hidden)pause()})
  on(document,'focusin',e=>{ if(!stage.contains(e.target) && e.target!==board && e.target!==action && e.target!==toggle)pause() })
  const observer = new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)pause()})
  observer.observe(calendar)
  on(calendar,'calendar-ready',()=>{
    if (!game) return
    if (state==='ready') reset()
    else align()
    board.focus({preventScroll:true})
  })
  const resize = new ResizeObserver(()=>{
    if (!game) return
    if (board.clientWidth>calendar.querySelector('.calendar-scroll').clientWidth || state==='ready') reset()
  })
  resize.observe(calendar)
  return () => { resize.disconnect();observer.disconnect();controller.abort();clearTimeout(timer);game?.free() }
}

(() => {
  const root = document.documentElement
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const read = key => { try { return localStorage.getItem('dakshck-' + key) } catch { return null } }
  let theme = read('theme') || 'dark'
  let motion = read('motion') || (read('reduced-motion') === 'true' ? 'reduced' : 'system')
  function apply() {
    root.dataset.theme = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme
    root.dataset.motion = motion === 'system' ? (reduce.matches ? 'reduced' : 'full') : motion
    document.dispatchEvent(new Event('preferences-change'))
  }
  window.portfolioPreference = (key, value) => {
    if (key === 'motion') motion = value
    else theme = value
    try { localStorage.setItem('dakshck-' + key, value) } catch {}
    apply()
  }
  dark.addEventListener('change', apply)
  reduce.addEventListener('change', apply)
  let themeTransition, requestedTheme
  document.addEventListener('click', event => {
    if (event.target.closest('.theme-button')) {
      const next = (requestedTheme ?? root.dataset.theme) === 'dark' ? 'light' : 'dark'
      requestedTheme = next
      themeTransition?.skipTransition()
      const switchTheme = () => {
        if (requestedTheme === next) window.portfolioPreference('theme', next)
      }
      if (!document.startViewTransition || reduce.matches || root.dataset.motion !== 'full') {
        switchTheme()
        requestedTheme = null
        return
      }
      root.classList.add('switching-theme')
      const transition = document.startViewTransition(switchTheme)
      themeTransition = transition
      transition.finished.finally(() => {
        if (themeTransition !== transition) return
        root.classList.remove('switching-theme')
        themeTransition = requestedTheme = null
      })
    }
  })
  apply()
  function startIntro() {
    const navigationType = performance.getEntriesByType('navigation')[0]?.type || 'navigate'
    const internalArrival = document.referrer && new URL(document.referrer).origin === location.origin
    const arriving = navigationType === 'reload' || (navigationType === 'navigate' && !internalArrival)
    if (arriving && location.pathname === '/' && !reduce.matches && root.dataset.motion !== 'reduced') {
      const lifetime = new AbortController()
      const {signal} = lifetime
      const stop = () => {
        lifetime.abort()
        root.classList.remove('booting')
      }
      root.classList.add('booting')
      for (const type of ['pointerdown', 'keydown', 'wheel', 'pagehide']) {
        window.addEventListener(type, stop, {passive:true, capture:true, signal})
      }
      document.addEventListener('visibilitychange', stop, {signal})
      document.addEventListener('preferences-change', stop, {signal})
      document.addEventListener('portfolio-leave', stop, {signal})
      document.addEventListener('animationend', event => {
        if (event.animationName === 'boot-first-frame') stop()
      }, {signal})
      const timeout = setTimeout(stop, 4000)
      signal.addEventListener('abort', () => clearTimeout(timeout), {once:true})
    }
  }
  if (document.hidden) document.addEventListener('visibilitychange',startIntro,{once:true})
  else startIntro()
})()

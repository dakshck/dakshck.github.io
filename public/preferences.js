(() => {
  const root = document.documentElement
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const read = key => { try { return localStorage.getItem('dakshck-' + key) } catch { return null } }
  let theme = read('theme') || 'system'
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
  apply()
})()

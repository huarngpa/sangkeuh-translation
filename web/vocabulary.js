// Only whole words and phrases explicitly approved by the operator.
// No global substitutions between o, ò, t and ṭ.
const vocabulary = (() => {
  const key = 'sangkeuh.vocabulary.v1'
  const defaults = 'obs => OBS\nhdmi => HDMI\nxlr => XLR\nusb => USB'
  function compile(value) {
    const rules = new Map()
    for (const line of value.normalize('NFC').split('\n')) {
      if (!line.trim()) continue
      const [from,to,...extra] = line.split('=>').map(x=>x.trim())
      if (!from || !to || extra.length || from.length>80 || to.length>80 || rules.size>=200)
        throw Error('Use one heard phrase => preferred spelling per line, up to 200 entries of 80 characters each.')
      rules.set(from.toLowerCase(),to)
    }
    if (!rules.size) return text=>text.normalize('NFC')
    const words = [...rules.keys()].sort((a,b)=>b.length-a.length)
      .map(word=>word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
    const re = new RegExp('(?<![\\p{L}\\p{M}\\p{N}])('+words.join('|')+')(?![\\p{L}\\p{M}\\p{N}])','giu')
    return text=>text.normalize('NFC').replace(re,m=>rules.get(m.toLowerCase())??m)
  }
  const read = ()=>localStorage.getItem(key) ?? defaults
  let apply = compile(defaults)
  function reload() {
    try { apply = compile(read()) } catch { apply = compile(defaults) }
  }
  reload()
  window.addEventListener('storage',reload)
  return {read, apply:text=>apply(text), save(value){
    const fn=compile(value)
    localStorage.setItem(key,value)
    apply=fn
  }}
})()

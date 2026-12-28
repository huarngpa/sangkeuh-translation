const providerNote = document.getElementById('provider')
let providerContext = 3
let displayedProvider = 'unavailable'
fetch('/translation-info').then(response => response.json()).then(({remote, provider, context_limit}) => {
  providerContext = context_limit || 3
  displayedProvider = provider
  providerNote.textContent = remote
    ? 'Audio stays local · Text sent to ' + provider + ' · Experimental'
    : 'Local processing · Experimental translation'
}).catch(() => {
  providerNote.textContent = 'Translation provider unavailable'
})

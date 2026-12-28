const providerNote = document.getElementById('provider')
let displayedProvider = 'unavailable'
fetch('/translation-info').then(response => response.json()).then(({remote, provider}) => {
  displayedProvider = provider
  providerNote.textContent = remote
    ? 'Audio stays local · Text sent to ' + provider + ' · Experimental'
    : 'Local processing · Experimental translation'
}).catch(() => {
  providerNote.textContent = 'Translation provider unavailable'
})

// The player and WebView share interaction logic, but use separate icon sets and surfaces.
(() => {
  const material = /Android|JuziRemote\//i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Android';
  document.documentElement.dataset.platform = material ? 'android' : 'h5';
  if(material)document.querySelector('meta[name="theme-color"]')?.setAttribute("content","#171310");
  const sprite = '/assets/icons/' + (material ? 'material' : 'line') + '.svg#';
  window.juziIcon = (name, modifier='') =>
    `<svg aria-hidden="true" class="glyph ${modifier}"><use href="${sprite}${name}"/></svg>`;
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-glyph]').forEach(node=>{
      node.insertAdjacentHTML('afterbegin',juziIcon(node.dataset.glyph));
    });
  });
})();

// Let Android Back dismiss overlays before leaving the active room.
window.JuziBack = () => {
  const dialog = Array.from(document.querySelectorAll('dialog[open]')).pop();
  if (dialog) {
    if (dialog.dispatchEvent(new Event('cancel',{cancelable:true}))) dialog.close();
    return true;
  }
  const actions = [
    ['.rLyrics.is-fullscreen','#rLyricFull'],
    ['#scanModal:not(.hidden)','#closeScanBtn'],
    ['#remotePairPanel:not(.hidden)','#closeRemotePair'],
    ['#playingListPanel:not(.hidden)','#closePlayingList'],
    ['#myPlaylistPanel:not(.hidden):not([inert])','#closeMyPlaylist'],
    ['#playlistPanel:not(.hidden):not([inert])','#closePlaylist'],
    ['#searchPanel:not(.hiddenBar)','#closeSearch'],
    ['#settings:not(.hidden)','#closeSettings'],
    ['#eventLuckyHostPanel:not(.hidden)','#closeEventLuckyHost'],
    ['#luckyOverlay:not(.hidden)','#luckyOverlay [data-action=close]']
  ];
  for(const [panel,close] of actions) if(document.querySelector(panel)&&document.querySelector(close)){
    document.querySelector(close).click();
    return true;
  }
  const tab=document.querySelector('.rFnGrid [aria-expanded=true]');
  if(tab){tab.click();return true;}
  return false;
};

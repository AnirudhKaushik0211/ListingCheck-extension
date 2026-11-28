(() => {
'use strict';
const BUILD_INFO = Object.freeze({"version":"0.3.0"});
// ---- popup ----
// Toolbar popup: a data notice and one button that opens the options page.
function initPopup() {
  const btn = document.getElementById('open');
  btn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
    window.close();
  });
}

initPopup();
})();

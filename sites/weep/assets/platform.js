// Point the download buttons at the visitor's platform.
//
// Every address on the page is already a working direct download of the newest
// release, and all three ship in the markup, so with JavaScript off, or on a
// platform none of them matches, the pages stand as written. What detection
// does is narrow the offer:
//
//   - in a [data-dl-row], the matching [data-dl] button becomes the primary one
//     and the other two are hidden (the Get WEEP band at the page's end, where
//     the top bar's Download leads, carries all three);
//   - the matching .dl-grid card of the landing page's Get WEEP band, and on
//     the Download and run page the table row holding the visitor's archive,
//     are marked [data-you], which the stylesheet gives a "Yours" chip.
//
// The addresses are GitHub's "latest release" ones, which need a file name
// that does not change from release to release: WEEP's release workflow
// attaches each archive under such a name beside the versioned one.
(function () {
  var files = {
    linux:   { file: 'weep-linux-x64.tar.gz',    label: 'Download for Linux' },
    windows: { file: 'weep-windows-x64.zip',     label: 'Download for Windows' },
    macos:   { file: 'weep-macos-universal.zip', label: 'Download for macOS' },
  };

  // userAgentData where it exists, the user-agent string otherwise. Android
  // and iOS deliberately match nothing: there is no build for either, and
  // offering one of the three desktop archives would be worse than offering none.
  function detect() {
    var ua = navigator.userAgent || '';
    var plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
    var s = (plat + ' ' + ua).toLowerCase();
    if (/android|iphone|ipad|ipod/.test(s)) return null;
    if (/win/.test(s)) return 'windows';
    if (/mac|darwin/.test(s)) return 'macos';
    if (/linux|x11|bsd/.test(s)) return 'linux';
    return null;
  }

  var me = detect();
  if (!me || !files[me]) return;
  var each = function (list, f) { Array.prototype.forEach.call(list, f); };

  // A row of per-platform buttons: keep the one that fits, drop the others.
  // The row's transitions are off while this happens: the script runs after
  // the first paint, and a button that fades in on load reads as a glitch.
  each(document.querySelectorAll('[data-dl-row]'), function (row) {
    var mine = row.querySelector('[data-dl="' + me + '"]');
    if (!mine) return;
    row.classList.add('dl-switching');
    each(row.querySelectorAll('[data-dl]'), function (btn) {
      if (btn === mine) return;
      btn.classList.remove('primary');
      btn.hidden = true;
    });
    mine.classList.add('primary');
    void row.offsetWidth;   // apply it before the transitions come back
    requestAnimationFrame(function () { row.classList.remove('dl-switching'); });
  });

  // The landing page's Get WEEP band: all three cards stay, the visitor's is
  // marked and the others' buttons step back.
  var card = document.querySelector('.dl-grid [data-platform="' + me + '"]');
  if (card) {
    card.setAttribute('data-you', '');
    card.parentNode.setAttribute('data-known', '');
  }

  // The manual's table of archives: mark the visitor's row.
  each(document.querySelectorAll('td a[href$="/' + files[me].file + '"]'), function (a) {
    var row = a.closest('tr');
    if (row) row.setAttribute('data-you', '');
  });
})();

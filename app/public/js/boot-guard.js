// A plain (non-module) script that runs before the app. If the first screen is not drawn within 15 seconds — files of an
// older and a newer version mixed after an update, or a sign-in that never answers — it offers to reload with fresh files instead of
// leaving «جارٍ التحميل» on screen. It clears this site's cached files and service worker first.
(function () {
  setTimeout(function () {
    if (window.uhubStarted) return;
    var main = document.getElementById('main');
    if (!main) return;
    main.innerHTML = '<div class="card"><h3>تعذّر تحميل المنصة</h3>' +
      '<p class="small">ربما حُدّثت المنصة أثناء فتحها. اضغط «إعادة التحميل» لجلب النسخة الأحدث.</p>' +
      '<button id="bootReload">إعادة التحميل</button></div>';
    document.getElementById('bootReload').onclick = function () {
      var done = function () { location.reload(); };
      var jobs = [];
      if (window.caches) jobs.push(caches.keys().then(function (k) { return Promise.all(k.map(function (n) { return caches.delete(n); })); }));
      if (navigator.serviceWorker) {
        jobs.push(navigator.serviceWorker.getRegistrations().then(function (r) { return Promise.all(r.map(function (x) { return x.unregister(); })); }));
      }
      Promise.all(jobs).then(done, done);
    };
  }, 15000);
})();

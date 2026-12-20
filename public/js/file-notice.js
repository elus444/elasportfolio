// Opening index.html by double-clicking it (a file:// address) cannot work: the page
// needs the Node server for its data and AI chat. Show clear instructions instead of
// a blank page. This is a classic script so it also runs on file://.
if (location.protocol === 'file:') {
  document.addEventListener('DOMContentLoaded', function () {
    var box = document.createElement('div');
    box.setAttribute('role', 'alert');
    box.style.cssText =
      'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;' +
      'padding:24px;background:#fcf9f5;color:#1c1c1a;font:16px/1.6 system-ui,sans-serif;';
    box.innerHTML =
      '<div style="max-width:560px"><h1 style="font:600 28px/1.2 Georgia,serif;margin:0 0 12px">' +
      'This page needs its server</h1>' +
      '<p>You opened the file directly, which browsers block. Start the app instead:</p>' +
      '<ol style="padding-left:20px"><li>Open a terminal in the project folder</li>' +
      '<li>Run <code>npm install</code> (first time only)</li>' +
      '<li>Run <code>npm run dev</code></li>' +
      '<li>Open <strong>http://localhost:3000</strong> in your browser</li></ol></div>';
    document.body.appendChild(box);
  });
}

'use strict';
hopthu.on('toast', (d) => { for (const k of ['channel', 'title', 'body']) document.getElementById('t-' + k).textContent = d[k]; });
document.body.addEventListener('click', () => hopthu.call('toast-click'));

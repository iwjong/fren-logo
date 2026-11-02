import { config } from './config.js';
import { createLogoScene } from './scene.js';
import './style.css';

const host = document.querySelector('#fren-scene');
const embedded = window.parent !== window;
const requestedOrigin = new URLSearchParams(location.search).get('parentOrigin');
const parentOrigin = config.allowedParentOrigins.includes(requestedOrigin) ? requestedOrigin : null;
let controller;
let scene;
let timeout;
let parentActive = !embedded;
let ownVisible = true;
let failed = false;
const listeners = new AbortController();
const send = (type) => {
  if (embedded && parentOrigin) window.parent.postMessage({type, version: 1}, parentOrigin);
};
const updateActive = () => scene?.setActive(!document.hidden && ownVisible && parentActive);
function fail(error) {
  if (failed) return;
  failed = true;
  clearTimeout(timeout);
  host.dataset.state = 'error';
  send('fren:error');
  controller?.abort();
  scene?.dispose();
  scene = null;
  console.warn('[FREN] Static logo retained:', error.message);
}
async function start() {
  failed = false;
  host.dataset.state = 'loading';
  controller = new AbortController();
  const run = controller;
  timeout = setTimeout(() => fail(new Error('Scene initialization timed out')), config.readyTimeoutMs);
  try {
    const result = await createLogoScene(host, {signal: run.signal, onError: fail});
    if (failed || controller !== run || run.signal.aborted) { result.dispose(); return; }
    scene = result;
    clearTimeout(timeout);
    host.dataset.state = 'ready';
    send('fren:ready');
    updateActive();
  } catch (error) { if (controller === run && !run.signal.aborted) fail(error); }
}
window.addEventListener('message', (event) => {
  if (!embedded || !parentOrigin || event.origin !== parentOrigin || event.source !== window.parent) return;
  const message = event.data;
  if (!message || typeof message !== 'object' || message.type !== 'fren:set-active' || message.version !== 1 || typeof message.active !== 'boolean') return;
  parentActive = message.active;
  updateActive();
}, {signal: listeners.signal});
document.addEventListener('visibilitychange', updateActive, {signal: listeners.signal});
const observer = new IntersectionObserver(([entry]) => { ownVisible = entry.isIntersecting; updateActive(); });
observer.observe(host);
function cleanup() {
  clearTimeout(timeout);
  controller?.abort();
  scene?.dispose();
  scene = null;
  controller = null;
}
window.addEventListener('pagehide', (event) => {
  cleanup();
  if (!event.persisted) { observer.disconnect(); listeners.abort(); }
}, {signal: listeners.signal});
window.addEventListener('pageshow', (event) => { if (event.persisted) start(); }, {signal: listeners.signal});
if (import.meta.hot) import.meta.hot.dispose(() => { cleanup(); observer.disconnect(); listeners.abort(); });
start();

/**
 * HA-BPMN-Manager: Dynamic Webpack publicPath bootstrap.
 *
 * Must be imported first by every entry point that triggers dynamic import(),
 * so async chunks resolve reliably even in WordPress subdirectories or behind
 * reverse proxies.
 *
 * @package HA_BPMN_Manager
 */

if (typeof window !== 'undefined' && window.bpmnSettings && window.bpmnSettings.assetsUrl) {
  const base = String(window.bpmnSettings.assetsUrl).replace(/\/+$/, '');
  // eslint-disable-next-line no-undef
  __webpack_public_path__ = `${base}/`;
}

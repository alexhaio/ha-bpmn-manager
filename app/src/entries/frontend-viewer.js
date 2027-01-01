/**
 * HA-BPMN-Manager: Frontend Viewer Entry Point
 *
 * Lightweight bundle for displaying interactive BPMN diagrams on public pages
 * without shipping the full Modeler, Properties Panel, Templates, or Quest HUD.
 *
 * @package HA_BPMN_Manager
 */

import '../modules/set-public-path.js';
import NavigatedViewer from 'bpmn-js/lib/NavigatedViewer';
import ZoomScrollModule from 'diagram-js/lib/navigation/zoomscroll';
import KeyboardMoveModule from 'diagram-js/lib/navigation/keyboard-move';
import MoveCanvasModule from 'diagram-js/lib/navigation/movecanvas';

// Core BPMN Styles
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';

import { initTaskDrawer } from '../modules/task-drawer.js';
import { initDiagramSearch } from '../modules/diagram-search.js';
import { initStepTracker } from '../modules/step-tracker.js';
import {
  DEFAULT_BPMN_XML,
  resolveUiLanguage,
  setActiveModelerLang,
  ensureTranslationDict,
  customTranslate,
  sanitizeFilename,
  downloadFile,
  extractSvgFromDom,
  getDiagramSvg,
  exportSvgToPng,
  observeButtonTypes
} from '../modules/shared-viewer.js';

async function fetchDiagramJson(endpoint, settings) {
  const shouldSendNonce = Boolean(settings.isLoggedIn && settings.rest_nonce);
  const headers = shouldSendNonce ? { 'X-WP-Nonce': settings.rest_nonce } : {};
  let res = await fetch(endpoint, { headers });

  // Cached public pages may carry an expired nonce: retry once without X-WP-Nonce on 403.
  if (res.status === 403 && shouldSendNonce) {
    res = await fetch(endpoint);
  }
  if (!res.ok) {
    throw new Error(`HTTP Error ${res.status}`);
  }
  return res.json();
}

async function initFrontendViewer(wrap, settings) {
  if (wrap.dataset.initialized === 'true') {
    return;
  }
  wrap.dataset.initialized = 'true';

  const endpoint = wrap.getAttribute('data-endpoint');
  const diagramTitle = wrap.getAttribute('data-title') || 'diagram';
  const canvasEl = wrap.querySelector('.ha-bpmn-canvas');
  const modulesConfig = settings.modules || {};
  const frontendConfig = settings.frontend || {};
  const i18n = settings.i18n || {};

  const uiLang = resolveUiLanguage(settings);
  setActiveModelerLang(uiLang);

  const dynamicModules = [
    ZoomScrollModule,
    KeyboardMoveModule,
    MoveCanvasModule
  ];

  const loadTasks = [ensureTranslationDict(uiLang)];
  let lintingOptions = undefined;

  if (modulesConfig.simulation && frontendConfig.tokenSim !== false) {
    loadTasks.push(
      Promise.all([
        import(/* webpackChunkName: "viewer-token-sim" */ 'bpmn-js-token-simulation/lib/viewer'),
        import(/* webpackChunkName: "viewer-token-sim" */ 'bpmn-js-token-simulation/assets/css/bpmn-js-token-simulation.css')
      ]).then(([mod]) => {
        if (mod && mod.default) dynamicModules.push(mod.default);
      }).catch((err) => console.warn('[HA-BPMN] Viewer TokenSim load skipped:', err))
    );
  }

  if (modulesConfig.minimap) {
    loadTasks.push(
      Promise.all([
        import(/* webpackChunkName: "minimap" */ 'diagram-js-minimap'),
        import(/* webpackChunkName: "minimap" */ 'diagram-js-minimap/assets/diagram-js-minimap.css')
      ]).then(([mod]) => {
        if (mod && mod.default) dynamicModules.push(mod.default);
      }).catch((err) => console.warn('[HA-BPMN] Viewer Minimap load skipped:', err))
    );
  }

  if (modulesConfig.linter) {
    loadTasks.push(
      Promise.all([
        import(/* webpackChunkName: "bpmnlint" */ 'bpmn-js-bpmnlint'),
        import(/* webpackChunkName: "bpmnlint" */ 'bpmn-js-bpmnlint/dist/assets/css/bpmn-js-bpmnlint.css'),
        import(/* webpackChunkName: "bpmnlint" */ '../bpmnlint-packed-config.js')
      ]).then(([lintMod, _css, cfgMod]) => {
        if (lintMod && lintMod.default) dynamicModules.push(lintMod.default);
        const cfg = (cfgMod && (cfgMod.default || cfgMod)) || undefined;
        if (cfg) {
          lintingOptions = { bpmnlint: cfg, active: false };
        }
      }).catch((err) => console.warn('[HA-BPMN] Viewer Linter load skipped:', err))
    );
  }

  await Promise.all(loadTasks);

  dynamicModules.push({
    translate: ['value', customTranslate]
  });

  const viewer = new NavigatedViewer({
    container: canvasEl,
    ...(lintingOptions ? { linting: lintingOptions } : {}),
    additionalModules: dynamicModules
  });

  observeButtonTypes(wrap);

  wrap.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn && btn.type !== 'button') {
      btn.setAttribute('type', 'button');
      btn.type = 'button';
    }
    const anchor = e.target.closest('a');
    if (anchor && anchor.getAttribute('target') !== '_blank') {
      const href = anchor.getAttribute('href');
      if (!href || href === '#' || href.startsWith('javascript:')) {
        e.preventDefault();
      }
    }
  }, false);

  try {
    const data = await fetchDiagramJson(endpoint, settings);
    const xml = (data && data.raw_content && data.raw_content.xml) || DEFAULT_BPMN_XML;
    await viewer.importXML(xml);

    const canvas = viewer.get('canvas');
    if (canvasEl && canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
      canvas.zoom('fit-viewport', 'auto');
    }

    const minimap = viewer.get('minimap', false);
    if (minimap && modulesConfig.minimap) {
      setTimeout(() => minimap.open(), 150);
    }

    if (wrap.getAttribute('data-drawer') !== '0') {
      initTaskDrawer(wrap, viewer, i18n);
    }
    initDiagramSearch(wrap, viewer, i18n);
    initStepTracker(wrap, viewer, i18n);
  } catch (err) {
    console.error('Failed to load diagram in frontend viewer:', err);
  }

  // Frontend Controls
  const zoomInBtn = wrap.querySelector('.ha-btn-zoom-in');
  const zoomResetBtn = wrap.querySelector('.ha-btn-zoom-reset');
  const zoomOutBtn = wrap.querySelector('.ha-btn-zoom-out');
  const downloadSvgBtn = wrap.querySelector('.ha-btn-download-svg');
  const downloadPngBtn = wrap.querySelector('.ha-btn-download-png');
  const downloadBpmnBtn = wrap.querySelector('.ha-btn-download-bpmn');
  const fullscreenBtn = wrap.querySelector('.ha-btn-fullscreen');

  if (zoomInBtn) {
    zoomInBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const canvas = viewer.get('canvas');
      canvas.zoom(canvas.zoom() * 1.25);
    });
  }

  if (zoomResetBtn) {
    zoomResetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      viewer.get('canvas').zoom('fit-viewport', 'auto');
    });
  }

  if (zoomOutBtn) {
    zoomOutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const canvas = viewer.get('canvas');
      canvas.zoom(canvas.zoom() * 0.75);
    });
  }

  if (downloadSvgBtn) {
    downloadSvgBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof viewer.saveSVG === 'function') {
        viewer.saveSVG().then(({ svg }) => {
          downloadFile(svg, sanitizeFilename(diagramTitle, 'svg'), 'image/svg+xml');
        }).catch(() => extractSvgFromDom(canvasEl, diagramTitle));
      } else {
        extractSvgFromDom(canvasEl, diagramTitle);
      }
    });
  }

  if (downloadPngBtn) {
    downloadPngBtn.addEventListener('click', (e) => {
      e.preventDefault();
      getDiagramSvg(viewer, canvasEl).then((svg) => {
        if (!svg) return;
        return exportSvgToPng(svg, sanitizeFilename(diagramTitle, 'png'), { fallbackEl: canvasEl });
      }).catch((err) => {
        console.error('Failed to export PNG:', err);
      });
    });
  }

  if (downloadBpmnBtn) {
    downloadBpmnBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof viewer.saveXML === 'function') {
        viewer.saveXML({ format: true }).then(({ xml }) => {
          downloadFile(xml, sanitizeFilename(diagramTitle, 'bpmn'), 'application/xml');
        }).catch((err) => console.error('Failed to export BPMN XML:', err));
      }
    });
  }

  if (fullscreenBtn) {
    let prevOverflow = '';
    const toggleFullscreen = (forceState) => {
      const next = typeof forceState === 'boolean' ? forceState : !wrap.classList.contains('fullscreen');
      if (next && !wrap.classList.contains('fullscreen')) {
        prevOverflow = document.body.style.overflow;
        wrap.classList.add('fullscreen');
        document.body.style.overflow = 'hidden';
      } else if (!next && wrap.classList.contains('fullscreen')) {
        wrap.classList.remove('fullscreen');
        document.body.style.overflow = prevOverflow;
      }
      setTimeout(() => {
        const canvas = viewer.get('canvas');
        if (canvas) {
          canvas.resized();
          if (canvasEl && canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
            canvas.zoom('fit-viewport', 'auto');
          }
        }
      }, 150);
    };

    fullscreenBtn.addEventListener('click', (e) => {
      e.preventDefault();
      toggleFullscreen();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && wrap.classList.contains('fullscreen')) {
        if (wrap.querySelector('.ha-bpmn-task-drawer.open, .ha-bpmn-search-bar.active')) {
          return;
        }
        toggleFullscreen(false);
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const settings = typeof bpmnSettings !== 'undefined' ? bpmnSettings : {};
  document.querySelectorAll('.ha-bpmn-viewer-wrap').forEach((wrap) => {
    initFrontendViewer(wrap, settings);
  });
});

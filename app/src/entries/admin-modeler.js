/**
 * HA-BPMN-Manager: Admin Modeler Entry Point
 *
 * Full BPMN 2.0 Modeler bundle for wp-admin post editor screens.
 * Heavy secondary tools (Templates, Quest HUD, Revisions, Auto-Layout,
 * QM Handbook, XML Code Editor, Token Simulation, Minimap, Linter) are
 * dynamically imported on demand to keep initial editor load fast.
 *
 * @package HA_BPMN_Manager
 */

import '../modules/set-public-path.js';
import BpmnModeler from 'bpmn-js/lib/Modeler';
import ZoomScrollModule from 'diagram-js/lib/navigation/zoomscroll';
import KeyboardMoveModule from 'diagram-js/lib/navigation/keyboard-move';
import AutoScrollModule from 'diagram-js/lib/features/auto-scroll';
import MoveCanvasModule from 'diagram-js/lib/navigation/movecanvas';
import GridSnappingModule from 'diagram-js/lib/features/grid-snapping';
import ColorPickerModule from 'bpmn-js-color-picker';

import {
  BpmnPropertiesPanelModule,
  BpmnPropertiesProviderModule
} from 'bpmn-js-properties-panel';
import '@bpmn-io/properties-panel/assets/properties-panel.css';

// Core BPMN Styles
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';

import { isQuestDiagram } from '../modules/is-quest-diagram.js';
import { initDiagramSearch } from '../modules/diagram-search.js';
import {
  DEFAULT_BPMN_XML,
  resolveUiLanguage,
  setActiveModelerLang,
  ensureTranslationDict,
  customTranslate,
  sanitizeFilename,
  downloadFile,
  getDiagramSvg,
  exportSvgToPng,
  observeButtonTypes
} from '../modules/shared-viewer.js';

export { setActiveModelerLang };

// Lazy-load certificate modal if called globally on editor screen
if (typeof window !== 'undefined' && typeof window.haBpmnShowCertificate !== 'function') {
  window.haBpmnShowCertificate = async (opts) => {
    const [certMod] = await Promise.all([
      import(/* webpackChunkName: "quest-cert" */ '../modules/quest/certificate.js'),
      import(/* webpackChunkName: "quest-hud" */ '../modules/quest/quest-hud.css')
    ]);
    if (certMod && certMod.showCertificateModal) {
      return certMod.showCertificateModal(opts);
    }
  };
}

let cachedQuestModule = null;
async function loadQuestHudModule() {
  if (!cachedQuestModule) {
    const [hudMod] = await Promise.all([
      import(/* webpackChunkName: "quest-hud" */ '../modules/quest/quest-hud.js'),
      import(/* webpackChunkName: "quest-hud" */ '../modules/quest/quest-hud.css')
    ]);
    cachedQuestModule = hudMod;
  }
  return cachedQuestModule;
}

let cachedTemplatesModule = null;
async function loadTemplatesModule() {
  if (!cachedTemplatesModule) {
    cachedTemplatesModule = await import(/* webpackChunkName: "templates" */ '../modules/templates.js');
  }
  return cachedTemplatesModule;
}

async function initAdminModeler(wrap, settings) {
  if (wrap.dataset.initialized === 'true') {
    return;
  }
  wrap.dataset.initialized = 'true';

  const diagramId = wrap.getAttribute('data-diagram-id');
  const endpoint = wrap.getAttribute('data-endpoint');
  const diagramTitle = wrap.getAttribute('data-title') || 'diagram';
  const canvasEl = wrap.querySelector('.ha-bpmn-canvas');
  const propContainerEl = wrap.querySelector('.properties-container');
  const dropOverlayEl = wrap.querySelector('.ha-bpmn-drop-overlay');
  const modulesConfig = settings.modules || {};
  const i18n = settings.i18n || {};

  let isDirty = false;
  let isSaving = false;
  let xmlEditorController = null;
  let xmlEditorLoadingPromise = null;

  const uiLang = resolveUiLanguage(settings);
  setActiveModelerLang(uiLang);

  const dynamicModules = [
    ZoomScrollModule,
    KeyboardMoveModule,
    ColorPickerModule,
    GridSnappingModule,
    MoveCanvasModule,
    AutoScrollModule
  ];

  const loadTasks = [ensureTranslationDict(uiLang)];
  let lintingOptions = undefined;

  if (modulesConfig.simulation) {
    loadTasks.push(
      Promise.all([
        import(/* webpackChunkName: "modeler-token-sim" */ 'bpmn-js-token-simulation'),
        import(/* webpackChunkName: "modeler-token-sim" */ 'bpmn-js-token-simulation/assets/css/bpmn-js-token-simulation.css')
      ]).then(([mod]) => {
        if (mod && mod.default) dynamicModules.push(mod.default);
      }).catch((err) => console.warn('[HA-BPMN] TokenSim load failed:', err))
    );
  }

  if (modulesConfig.minimap) {
    loadTasks.push(
      Promise.all([
        import(/* webpackChunkName: "minimap" */ 'diagram-js-minimap'),
        import(/* webpackChunkName: "minimap" */ 'diagram-js-minimap/assets/diagram-js-minimap.css')
      ]).then(([mod]) => {
        if (mod && mod.default) dynamicModules.push(mod.default);
      }).catch((err) => console.warn('[HA-BPMN] Minimap load failed:', err))
    );
  }

  if (modulesConfig.linter) {
    loadTasks.push(
      Promise.all([
        import(/* webpackChunkName: "bpmnlint" */ 'bpmn-js-bpmnlint'),
        import(/* webpackChunkName: "bpmnlint" */ 'bpmn-js-bpmnlint/dist/assets/css/bpmn-js-bpmnlint.css'),
        import(/* webpackChunkName: "bpmnlint" */ '../bpmnlint-packed-config.js'),
        import(/* webpackChunkName: "bpmnlint" */ '../modules/quest/custom-lint-rules.js')
      ]).then(([lintMod, _css, cfgMod, customMod]) => {
        if (lintMod && lintMod.default) dynamicModules.push(lintMod.default);
        const baseCfg = (cfgMod && (cfgMod.default || cfgMod)) || undefined;
        if (baseCfg) {
          const extendedCfg = (customMod && typeof customMod.wrapBpmnlintConfig === 'function')
            ? customMod.wrapBpmnlintConfig(baseCfg)
            : baseCfg;
          lintingOptions = { bpmnlint: extendedCfg, active: false };
        }
      }).catch((err) => console.warn('[HA-BPMN] Linter load failed:', err))
    );
  }

  if (modulesConfig.properties && propContainerEl) {
    dynamicModules.push(BpmnPropertiesPanelModule);
    dynamicModules.push(BpmnPropertiesProviderModule);
  }

  await Promise.all(loadTasks);

  dynamicModules.push({
    translate: ['value', customTranslate]
  });

  const modeler = new BpmnModeler({
    container: canvasEl,
    propertiesPanel: modulesConfig.properties && propContainerEl ? {
      parent: propContainerEl
    } : undefined,
    ...(lintingOptions ? { linting: lintingOptions } : {}),
    additionalModules: dynamicModules
  });

  // Suppress third-party ContextPad#getPad deprecation warning logged by diagram-js
  try {
    const contextPad = modeler.get('contextPad', false);
    if (contextPad) {
      const proto = Object.getPrototypeOf(contextPad);
      if (proto && typeof proto.getPad === 'function' && !proto._getPadPatched) {
        const origGetPad = proto.getPad;
        proto.getPad = function(target) {
          const origWarn = console.warn;
          console.warn = function(...args) {
            const first = args[0];
            const msg = (first && (first.message || (typeof first === 'string' ? first : ''))) || '';
            if (msg.includes('ContextPad#getPad is deprecated')) {
              return;
            }
            origWarn.apply(console, args);
          };
          try {
            return origGetPad.call(this, target);
          } finally {
            console.warn = origWarn;
          }
        };
        proto._getPadPatched = true;
      }
    }
  } catch (_) {}

  observeButtonTypes(wrap);

  // Capture-phase click interceptor preventing editor buttons from submitting #post
  wrap.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (button) {
      if (button.type !== 'button') {
        button.type = 'button';
        button.setAttribute('type', 'button');
      }
      if (button.getAttribute('type') !== 'button' || button.type === 'submit') {
        e.preventDefault();
      }
    }
    const anchor = e.target.closest('a');
    if (anchor && anchor.getAttribute('target') !== '_blank') {
      const href = anchor.getAttribute('href');
      if (!href || href === '#' || href.startsWith('javascript:')) {
        e.preventDefault();
      }
    }
  }, true);

  // Prevent Enter key inside single-line inputs from submitting #post
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'textarea' || e.target?.isContentEditable) {
        return;
      }
      if (tag === 'input') {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.target.blur === 'function') {
          e.target.blur();
        }
      }
    }
  }, true);

  const xmlInput = wrap.querySelector('[name="bpmn_xml"]') || document.getElementById('bpmn_xml');

  const syncXmlToForm = () => {
    if (!xmlInput) return;
    if (xmlEditorController && xmlEditorController.isXmlMode()) {
      const val = xmlEditorController.getValue();
      if (val && val.includes('definitions')) {
        xmlInput.value = val;
      }
      return;
    }
    modeler.saveXML({ format: true }).then(({ xml }) => {
      if (xml && xml.indexOf('definitions') !== -1) {
        xmlInput.value = xml;
      }
    }).catch((err) => {
      console.warn('Failed to auto-sync BPMN XML to form:', err);
    });
  };

  // Helper: ensure visual mode is active before canvas-only operations
  const ensureVisualMode = async () => {
    if (xmlEditorController && xmlEditorController.isXmlMode()) {
      const ok = await xmlEditorController.switchToVisualMode();
      if (!ok) {
        alert(i18n.xmlSaveError || 'Please fix the XML syntax errors before continuing.');
        return false;
      }
    }
    return true;
  };

  // Toolbar Elements
  const undoBtn = wrap.querySelector('.ha-btn-undo');
  const redoBtn = wrap.querySelector('.ha-btn-redo');
  const zoomInBtn = wrap.querySelector('.ha-btn-zoom-in');
  const zoomResetBtn = wrap.querySelector('.ha-btn-zoom-reset');
  const zoomOutBtn = wrap.querySelector('.ha-btn-zoom-out');
  const templatesBtn = wrap.querySelector('.ha-btn-templates');
  const questBtn = wrap.querySelector('.ha-btn-quest');
  const langSelect = wrap.querySelector('.ha-select-user-lang');
  const importBtn = wrap.querySelector('.ha-btn-import');
  const importFileInput = wrap.querySelector('.ha-bpmn-import-file-input');
  const canvasParentEl = wrap.querySelector('.ha-bpmn-canvas-parent');
  const autolayoutBtn = wrap.querySelector('.ha-btn-autolayout');
  const revisionsBtn = wrap.querySelector('.ha-btn-revisions');
  const qmHandbookBtn = wrap.querySelector('.ha-btn-qm-handbook');
  const fullscreenBtn = wrap.querySelector('.ha-btn-fullscreen');
  const downloadSvgBtn = wrap.querySelector('.ha-btn-download-svg');
  const downloadPngBtn = wrap.querySelector('.ha-btn-download-png');
  const downloadBpmnBtn = wrap.querySelector('.ha-btn-download-bpmn');
  const togglePropBtn = wrap.querySelector('.ha-btn-toggle-properties');
  const propWrapEl = wrap.querySelector('.ha-bpmn-properties-panel-wrap');
  const xmlModeBtn = wrap.querySelector('.ha-btn-mode-xml');

  const getActiveLanguage = () => {
    const lang = resolveUiLanguage(settings);
    setActiveModelerLang(lang);
    return lang;
  };
  setActiveModelerLang(getActiveLanguage());

  const majorHistory = { past: [], future: [] };

  const updateUndoRedoState = () => {
    try {
      const commandStack = modeler.get('commandStack', false);
      const canUndo = (commandStack ? commandStack.canUndo() : false) || majorHistory.past.length > 0;
      const canRedo = (commandStack ? commandStack.canRedo() : false) || majorHistory.future.length > 0;
      const inXmlMode = xmlEditorController && xmlEditorController.isXmlMode();

      if (undoBtn) {
        undoBtn.disabled = inXmlMode || !canUndo;
        undoBtn.classList.toggle('disabled', inXmlMode || !canUndo);
      }
      if (redoBtn) {
        redoBtn.disabled = inXmlMode || !canRedo;
        redoBtn.classList.toggle('disabled', inXmlMode || !canRedo);
      }
    } catch (_) {}
  };

  const triggerUndo = async () => {
    if (xmlEditorController && xmlEditorController.isXmlMode()) return;
    try {
      const commandStack = modeler.get('commandStack', false);
      if (commandStack && commandStack.canUndo()) {
        commandStack.undo();
        updateUndoRedoState();
        return;
      }
      if (majorHistory.past.length > 0) {
        const { xml: currentXml } = await modeler.saveXML({ format: true });
        const previousXml = majorHistory.past.pop();
        majorHistory.future.push(currentXml);
        await modeler.importXML(previousXml);
        modeler.get('canvas').zoom('fit-viewport', 'auto');
        isDirty = true;
        syncXmlToForm();
        updateUndoRedoState();
      }
    } catch (err) {
      console.warn('[HA-BPMN] Undo error:', err);
    }
  };

  const triggerRedo = async () => {
    if (xmlEditorController && xmlEditorController.isXmlMode()) return;
    try {
      const commandStack = modeler.get('commandStack', false);
      if (commandStack && commandStack.canRedo()) {
        commandStack.redo();
        updateUndoRedoState();
        return;
      }
      if (majorHistory.future.length > 0) {
        const { xml: currentXml } = await modeler.saveXML({ format: true });
        const nextXml = majorHistory.future.pop();
        majorHistory.past.push(currentXml);
        await modeler.importXML(nextXml);
        modeler.get('canvas').zoom('fit-viewport', 'auto');
        isDirty = true;
        syncXmlToForm();
        updateUndoRedoState();
      }
    } catch (err) {
      console.warn('[HA-BPMN] Redo error:', err);
    }
  };

  if (undoBtn) {
    undoBtn.disabled = true;
    undoBtn.classList.add('disabled');
  }
  if (redoBtn) {
    redoBtn.disabled = true;
    redoBtn.classList.add('disabled');
  }

  let syncTimer = null;
  modeler.on('commandStack.changed', () => {
    isDirty = true;
    updateUndoRedoState();
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncXmlToForm, 400);
  });

  const beforeUnloadHandler = (e) => {
    if (isDirty && !isSaving) {
      e.preventDefault();
      e.returnValue = i18n.unsavedWarning || 'Unsaved changes';
      return e.returnValue;
    }
  };
  window.addEventListener('beforeunload', beforeUnloadHandler);

  const disableUnloadProtection = () => {
    isSaving = true;
    isDirty = false;
    window.removeEventListener('beforeunload', beforeUnloadHandler);
    window.onbeforeunload = null;
    if (window.jQuery) {
      window.jQuery(window).off('beforeunload.edit-post');
      window.jQuery(window).off('beforeunload');
    }
    if (window.wp && window.wp.autosave && window.wp.autosave.local) {
      try {
        window.wp.autosave.local.hasChanges = false;
      } catch (_) {}
    }
  };

  // Lazy XML Code Editor loader (triggered on first click on XML mode button)
  const ensureXmlEditor = () => {
    if (xmlEditorController) return Promise.resolve(xmlEditorController);
    if (!xmlEditorLoadingPromise) {
      xmlEditorLoadingPromise = import(/* webpackChunkName: "xml-editor" */ '../modules/xml-editor.js')
        .then((mod) => {
          xmlEditorController = mod.initXmlCodeEditor({
            wrap,
            modeler,
            settings,
            majorHistory,
            syncXmlToForm,
            onDirty: () => {
              isDirty = true;
            },
            onUndoRedoUpdate: updateUndoRedoState
          });
          return xmlEditorController;
        })
        .catch((err) => {
          console.error('[HA-BPMN] Failed to load XML editor module:', err);
          xmlEditorLoadingPromise = null;
          return null;
        });
    }
    return xmlEditorLoadingPromise;
  };

  if (xmlModeBtn) {
    const firstClickHandler = async (e) => {
      if (xmlEditorController) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const ctrl = await ensureXmlEditor();
      if (ctrl) {
        xmlModeBtn.removeEventListener('click', firstClickHandler, true);
        await ctrl.switchToXmlMode();
      }
    };
    xmlModeBtn.addEventListener('click', firstClickHandler, true);
  }

  // Case-insensitive Ctrl+S / Cmd+S shortcut
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      const saveBtn = document.getElementById('save-post') || document.getElementById('publish');
      if (saveBtn) {
        e.preventDefault();
        saveBtn.click();
      }
    }
  });

  // Load Diagram from REST API
  let loadedXml = DEFAULT_BPMN_XML;
  fetch(endpoint, {
    headers: settings.rest_nonce ? { 'X-WP-Nonce': settings.rest_nonce } : {}
  })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      return res.json();
    })
    .then((data) => {
      loadedXml = (data && data.raw_content && data.raw_content.xml) || DEFAULT_BPMN_XML;
      if (xmlInput && !xmlInput.value) {
        xmlInput.value = loadedXml;
      }
      return modeler.importXML(loadedXml);
    })
    .then(() => {
      const canvas = modeler.get('canvas');
      if (canvasEl && canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
        canvas.zoom('fit-viewport', 'auto');
      }
      isDirty = false;
      syncXmlToForm();
      updateUndoRedoState();

      const minimap = modeler.get('minimap', false);
      if (minimap && modulesConfig.minimap) {
        setTimeout(() => minimap.open(), 150);
      }

      if (modulesConfig.quest !== false && isQuestDiagram(loadedXml)) {
        setTimeout(async () => {
          const mod = await loadQuestHudModule();
          mod.initQuestHUD(wrap, modeler, { lang: getActiveLanguage() });
        }, 300);
      }
    })
    .catch((err) => {
      console.error('Failed to load BPMN diagram:', err);
      const fallbackXml = (xmlInput && xmlInput.value && xmlInput.value.indexOf('definitions') !== -1)
        ? xmlInput.value
        : DEFAULT_BPMN_XML;
      modeler.importXML(fallbackXml).then(() => {
        if (canvasEl && canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
          modeler.get('canvas').zoom('fit-viewport', 'auto');
        }
        updateUndoRedoState();
        if (modulesConfig.quest !== false && isQuestDiagram(fallbackXml)) {
          setTimeout(async () => {
            const mod = await loadQuestHudModule();
            mod.initQuestHUD(wrap, modeler, { lang: getActiveLanguage() });
          }, 300);
        }
      });
    });

  if (undoBtn) {
    undoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      triggerUndo();
    });
  }
  if (redoBtn) {
    redoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      triggerRedo();
    });
  }

  try {
    const editorActions = modeler.get('editorActions', false);
    if (editorActions) {
      if (editorActions.isRegistered('undo')) editorActions.unregister('undo');
      editorActions.register('undo', triggerUndo);
      if (editorActions.isRegistered('redo')) editorActions.unregister('redo');
      editorActions.register('redo', triggerRedo);
    }
  } catch (_) {}

  window.addEventListener('keydown', (e) => {
    if (xmlEditorController && xmlEditorController.isXmlMode()) {
      return;
    }
    const targetTag = (e.target?.tagName || '').toLowerCase();
    if (targetTag === 'input' || targetTag === 'textarea' || e.target?.isContentEditable) {
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;

    if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      triggerUndo();
    } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
      e.preventDefault();
      triggerRedo();
    }
  });

  if (zoomInBtn) {
    zoomInBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const canvas = modeler.get('canvas');
      canvas.zoom(canvas.zoom() * 1.25);
    });
  }
  if (zoomResetBtn) {
    zoomResetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      modeler.get('canvas').zoom('fit-viewport', 'auto');
    });
  }
  if (zoomOutBtn) {
    zoomOutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const canvas = modeler.get('canvas');
      canvas.zoom(canvas.zoom() * 0.75);
    });
  }

  if (fullscreenBtn) {
    fullscreenBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const isZen = wrap.classList.toggle('fullscreen-zen');
      document.body.classList.toggle('ha-bpmn-zen-mode', isZen);
      setTimeout(() => {
        if (canvasEl && canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
          modeler.get('canvas').resized();
        }
      }, 100);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && wrap.classList.contains('fullscreen-zen')) {
        // Let open modals, search bars, or drawers consume Escape first.
        if (
          document.querySelector('.ha-bpmn-modal-backdrop, .ha-quest-confirm-overlay') ||
          wrap.querySelector('.ha-bpmn-search-bar.active, .ha-bpmn-task-drawer.open')
        ) {
          return;
        }
        wrap.classList.remove('fullscreen-zen');
        document.body.classList.remove('ha-bpmn-zen-mode');
        setTimeout(() => {
          if (canvasEl && canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
            modeler.get('canvas').resized();
          }
        }, 100);
      }
    });
  }

  if (downloadSvgBtn) {
    downloadSvgBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!(await ensureVisualMode())) return;
      modeler.saveSVG().then(({ svg }) => {
        downloadFile(svg, sanitizeFilename(diagramTitle, 'svg'), 'image/svg+xml');
      }).catch((err) => console.error('Failed to export SVG:', err));
    });
  }

  if (downloadPngBtn) {
    downloadPngBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!(await ensureVisualMode())) return;
      getDiagramSvg(modeler, canvasEl).then((svg) => {
        if (!svg) return;
        return exportSvgToPng(svg, sanitizeFilename(diagramTitle, 'png'), { fallbackEl: canvasEl });
      }).catch((err) => console.error('Failed to export PNG:', err));
    });
  }

  if (downloadBpmnBtn) {
    downloadBpmnBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (xmlEditorController && xmlEditorController.isXmlMode()) {
        downloadFile(xmlEditorController.getValue(), sanitizeFilename(diagramTitle, 'bpmn'), 'application/xml');
        return;
      }
      modeler.saveXML({ format: true }).then(({ xml }) => {
        downloadFile(xml, sanitizeFilename(diagramTitle, 'bpmn'), 'application/xml');
      }).catch((err) => console.error('Failed to export BPMN:', err));
    });
  }

  if (togglePropBtn && propWrapEl) {
    togglePropBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const isCollapsed = propWrapEl.classList.toggle('collapsed');
      togglePropBtn.classList.toggle('active', !isCollapsed);
      setTimeout(() => modeler.get('canvas').resized(), 200);
    });
  }

  // Templates Modal (lazy-loaded)
  if (templatesBtn && modulesConfig.templates !== false) {
    templatesBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      const tplMod = await loadTemplatesModule();
      tplMod.showTemplateModal(async (tplXml, tplTitle) => {
        const confirmMsg = i18n.unsavedConfirm || 'Unsaved changes will be lost. Do you really want to proceed?';
        if (isDirty && !confirm(confirmMsg)) {
          return;
        }
        if (!(await ensureVisualMode())) return;
        try {
          const { xml: currentXml } = await modeler.saveXML({ format: true });
          majorHistory.past.push(currentXml);
          majorHistory.future = [];
          await modeler.importXML(tplXml);
          modeler.get('canvas').zoom('fit-viewport', 'auto');
          isDirty = true;
          syncXmlToForm();
          updateUndoRedoState();

          if ((tplTitle && (tplTitle.includes('Quest') || tplTitle.includes('Abenteuer'))) || isQuestDiagram(tplXml)) {
            setTimeout(async () => {
              const hudMod = await loadQuestHudModule();
              const hud = hudMod.initQuestHUD(wrap, modeler, { lang: getActiveLanguage() });
              if (hud && hud.isMinimized) {
                hud.isMinimized = false;
                hud.render();
                hud.bindEvents();
              }
            }, 300);
          }
        } catch (err) {
          console.error('Failed to load template:', err);
        }
      }, i18n);
    });
  }

  const importBpmnXml = async (xmlString, fileName = '') => {
    if (!xmlString || typeof xmlString !== 'string') {
      alert(i18n.importError || 'Failed to import BPMN diagram.');
      return;
    }
    if (!/<(?:[a-z0-9_-]+:)?definitions\b/i.test(xmlString)) {
      alert(i18n.invalidXml || 'The selected file is not a valid BPMN 2.0 XML document.');
      return;
    }
    const confirmMsg = i18n.unsavedConfirm || 'Unsaved changes will be lost. Do you really want to proceed?';
    if (isDirty && !confirm(confirmMsg)) {
      return;
    }
    if (!(await ensureVisualMode())) return;

    try {
      const { xml: currentXml } = await modeler.saveXML({ format: true });
      majorHistory.past.push(currentXml);
      majorHistory.future = [];
      await modeler.importXML(xmlString);
      modeler.get('canvas').zoom('fit-viewport', 'auto');
      isDirty = true;
      syncXmlToForm();
      updateUndoRedoState();

      if (fileName) {
        const baseName = fileName.replace(/\.(bpmn|xml)$/i, '');
        const titleInput = document.getElementById('title');
        if (titleInput && (!titleInput.value || titleInput.value.trim() === '' || titleInput.value.trim().toLowerCase() === 'auto draft')) {
          titleInput.value = baseName;
          titleInput.dispatchEvent(new Event('input', { bubbles: true }));
          titleInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    } catch (err) {
      console.error('[HA-BPMN] Import failed:', err);
      alert((i18n.importError || 'Failed to import BPMN diagram: ') + (err.message || err));
    }
  };

  const handleSelectedFile = (file) => {
    if (!file) return;
    const name = file.name || '';
    if (!/\.(bpmn|xml)$/i.test(name)) {
      alert(i18n.invalidFileType || 'Invalid file format. Please upload a .bpmn or .xml file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => importBpmnXml(e.target.result, name);
    reader.onerror = () => alert(i18n.fileReadError || 'Error reading the file.');
    reader.readAsText(file);
  };

  if (importBtn && importFileInput) {
    importBtn.addEventListener('click', (e) => {
      e.preventDefault();
      importFileInput.value = '';
      importFileInput.click();
    });
    importFileInput.addEventListener('change', (e) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        handleSelectedFile(files[0]);
      }
    });
  }

  if (canvasParentEl) {
    let dragCounter = 0;
    canvasParentEl.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter++;
      canvasParentEl.classList.add('drag-active');
    });
    canvasParentEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      canvasParentEl.classList.add('drag-active');
    });
    canvasParentEl.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        canvasParentEl.classList.remove('drag-active');
      }
    });
    canvasParentEl.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter = 0;
      canvasParentEl.classList.remove('drag-active');
      const files = e.dataTransfer ? e.dataTransfer.files : null;
      if (files && files.length > 0) {
        handleSelectedFile(files[0]);
      }
    });
  }

  // Auto-Layout (lazy-loaded)
  if (autolayoutBtn) {
    autolayoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!(await ensureVisualMode())) return;
      autolayoutBtn.classList.add('loading');
      try {
        const [{ layoutProcess }, { xml }] = await Promise.all([
          import(/* webpackChunkName: "auto-layout" */ 'bpmn-auto-layout'),
          modeler.saveXML({ format: true })
        ]);
        const layoutedXml = await layoutProcess(xml);
        if (layoutedXml && layoutedXml !== xml) {
          majorHistory.past.push(xml);
          majorHistory.future = [];
          await modeler.importXML(layoutedXml);
          modeler.get('canvas').zoom('fit-viewport', 'auto');
          isDirty = true;
          syncXmlToForm();
          updateUndoRedoState();
        }
      } catch (err) {
        console.error('[HA-BPMN] Auto-Layout error:', err);
        alert((i18n.autoLayoutError || 'Error during automatic layout calculation: ') + (err.message || err));
      } finally {
        autolayoutBtn.classList.remove('loading');
      }
    });
  }

  // Revisions & Semantic Diff (lazy-loaded)
  if (revisionsBtn) {
    revisionsBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      const revMod = await import(/* webpackChunkName: "revisions" */ '../modules/revisions.js');
      revMod.openRevisionsModal(modeler, diagramId, settings.rest_base, settings.rest_nonce, i18n, {
        onBeforeRestore: () => ensureVisualMode(),
        onAfterRestore: (prevXml) => {
          if (prevXml) {
            majorHistory.past.push(prevXml);
            majorHistory.future = [];
          }
          isDirty = true;
          syncXmlToForm();
          updateUndoRedoState();
        }
      });
    });
  }

  // QM Process Handbook (lazy-loaded)
  if (qmHandbookBtn && modulesConfig.handbook !== false) {
    qmHandbookBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!(await ensureVisualMode())) return;
      const hbMod = await import(/* webpackChunkName: "qm-handbook" */ '../modules/qm-handbook.js');
      hbMod.openQmHandbook(modeler, diagramTitle, i18n, canvasEl);
    });
  }

  // Interactive Quest HUD (lazy-loaded)
  if (questBtn && modulesConfig.quest !== false) {
    questBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!(await ensureVisualMode())) return;

      let currentXml = '';
      try {
        const result = await modeler.saveXML({ format: false });
        currentXml = result.xml || '';
      } catch (_) {
        currentXml = (xmlInput && xmlInput.value) || '';
      }

      const existingHud = wrap.__questHUDInstance;
      const [hudMod, tplMod] = await Promise.all([loadQuestHudModule(), loadTemplatesModule()]);

      if (isQuestDiagram(currentXml)) {
        if (!existingHud || !document.body.contains(existingHud.hudElement) || existingHud.isMinimized) {
          const hud = hudMod.initQuestHUD(wrap, modeler, { lang: getActiveLanguage() });
          hud.isMinimized = false;
          hud.render();
          hud.bindEvents();
          hud.focusCurrentChapter();
          hud.showToast(hud.t('questOpened'), 3000);
          return;
        }
        existingHud.focusCurrentChapter();
        existingHud.showToast(existingHud.t('questAlreadyOpen'), 4000);
      } else {
        const userLang = getActiveLanguage();
        tplMod.showQuestConfirmModal(async (questXml, selectedLang) => {
          if (!(await ensureVisualMode())) return;
          try {
            const { xml: prevXml } = await modeler.saveXML({ format: true });
            majorHistory.past.push(prevXml);
            majorHistory.future = [];
            await modeler.importXML(questXml);
            modeler.get('canvas').zoom('fit-viewport', 'auto');
            isDirty = true;
            syncXmlToForm();
            updateUndoRedoState();
            const hud = hudMod.initQuestHUD(wrap, modeler, { lang: selectedLang || userLang });
            hud.isMinimized = false;
            hud.render();
            hud.bindEvents();
            hud.focusCurrentChapter();
          } catch (err) {
            console.error('[HA-BPMN] Failed to load Quest diagram:', err);
          }
        }, { lang: userLang });
      }
    });
  }

  // Language Selector
  if (langSelect) {
    const savedUserLang = localStorage.getItem('ha_bpmn_user_lang');
    const backendDefault = (settings.defaultLanguage && settings.defaultLanguage !== 'auto')
      ? settings.defaultLanguage
      : (settings.siteLanguage && settings.siteLanguage !== 'auto' ? settings.siteLanguage : '');
    langSelect.value = savedUserLang || backendDefault || '';

    langSelect.addEventListener('change', async (e) => {
      const selected = e.target.value;
      if (selected) {
        localStorage.setItem('ha_bpmn_user_lang', selected);
      } else {
        localStorage.removeItem('ha_bpmn_user_lang');
      }
      const newLang = getActiveLanguage();
      await ensureTranslationDict(newLang);
      setActiveModelerLang(newLang);

      if (modulesConfig.quest !== false) {
        const hud = wrap.__questHUDInstance;
        if (hud && typeof hud.setLanguage === 'function') {
          hud.setLanguage(newLang);
        }

        try {
          const { xml: currentXml } = await modeler.saveXML({ format: false });
          if (isQuestDiagram(currentXml)) {
            if (!(await ensureVisualMode())) return;
            const tplMod = await loadTemplatesModule();
            const localizedQuestXml = tplMod.getQuestXml(newLang);
            if (localizedQuestXml && typeof DOMParser !== 'undefined') {
              const doc = new DOMParser().parseFromString(localizedQuestXml, 'application/xml');
              const elementRegistry = modeler.get('elementRegistry');
              const modeling = modeler.get('modeling');
              const updatesById = new Map();

              doc.querySelectorAll('[id]').forEach((node) => {
                const id = node.getAttribute('id');
                if (!id) return;
                const props = {};
                if (node.hasAttribute('name')) {
                  props.name = node.getAttribute('name');
                }
                if (node.localName === 'textAnnotation') {
                  const textEl = Array.from(node.children || []).find((c) => c.localName === 'text');
                  if (textEl) {
                    props.text = textEl.textContent || '';
                  }
                }
                if (Object.keys(props).length > 0) {
                  updatesById.set(id, props);
                }
              });

              elementRegistry.getAll().forEach((el) => {
                const props = updatesById.get(el.id);
                if (props) {
                  modeling.updateProperties(el, props);
                }
              });

              syncXmlToForm();
              if (hud && typeof hud.goToChapter === 'function') {
                hud.goToChapter(hud.currentChapterIndex);
              }
            }
          }
        } catch (err) {
          console.warn('[HA-BPMN] Dynamic quest diagram translation warning:', err);
        }
      }
    });
  }

  initDiagramSearch(wrap, modeler, i18n);

  // Intercept Form Submission to validate XML & export SVG before saving
  const postForm = document.getElementById('post');
  if (postForm) {
    postForm.addEventListener('submit', function(e) {
      if (postForm.dataset.haBpmnSaving === 'true') {
        return;
      }

      const submitter = e.submitter;
      const isExplicitSubmitter = submitter && (
        submitter.id === 'publish' ||
        submitter.id === 'save-post' ||
        submitter.name === 'publish' ||
        submitter.name === 'save' ||
        submitter.classList.contains('ha-btn-save')
      );
      const isIntentionalSave = isSaving || isExplicitSubmitter;

      if (!isIntentionalSave) {
        console.warn('[HA-BPMN] Blocked accidental form submission inside editor canvas/controls.');
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }

      e.preventDefault();
      e.stopImmediatePropagation();

      postForm.dataset.haBpmnSaving = 'true';

      postForm.querySelectorAll('.ha-bpmn-temp-submitter').forEach((el) => el.remove());
      if (submitter && submitter.name && !postForm.querySelector(`input[type="hidden"][name="${submitter.name}"]`)) {
        const hiddenBtn = document.createElement('input');
        hiddenBtn.type = 'hidden';
        hiddenBtn.name = submitter.name;
        hiddenBtn.value = submitter.value || '1';
        hiddenBtn.className = 'ha-bpmn-temp-submitter';
        postForm.appendChild(hiddenBtn);
      }

      const xmlTarget = wrap.querySelector('[name="bpmn_xml"]') || document.getElementById('bpmn_xml');
      const svgTarget = wrap.querySelector('[name="bpmn_svg_cache"]') || document.getElementById('bpmn_svg_cache');

      const restoreDirtyState = () => {
        delete postForm.dataset.haBpmnSaving;
        isSaving = false;
      };

      const submitCleanly = () => {
        disableUnloadProtection();
        HTMLFormElement.prototype.submit.call(postForm);
      };

      if (xmlEditorController && xmlEditorController.isXmlMode()) {
        const xmlCheck = xmlEditorController.validateCurrent();
        if (!xmlCheck.valid) {
          restoreDirtyState();
          alert(i18n.xmlSaveError || xmlCheck.error || 'Invalid BPMN XML.');
          return;
        }
        modeler.importXML(xmlCheck.xml)
          .then(() => modeler.saveSVG().catch(() => ({ svg: '' })))
          .then(({ svg }) => {
            if (xmlTarget) xmlTarget.value = xmlCheck.xml;
            if (svgTarget && svg) svgTarget.value = svg;
            submitCleanly();
          })
          .catch((err) => {
            restoreDirtyState();
            alert((i18n.importError || 'Failed to import BPMN diagram: ') + ((err && err.message) || err));
          });
        return;
      }

      Promise.all([
        modeler.saveXML({ format: true }),
        modeler.saveSVG().catch(() => ({ svg: '' }))
      ])
        .then(([{ xml }, { svg }]) => {
          if (xmlTarget && xml) xmlTarget.value = xml;
          if (svgTarget && svg) svgTarget.value = svg;
          submitCleanly();
        })
        .catch((err) => {
          console.error('Error exporting XML/SVG on save:', err);
          submitCleanly();
        });
    }, true);
  }

  // Hide disabled optional module controls
  if (!modulesConfig.properties) {
    if (togglePropBtn) togglePropBtn.style.display = 'none';
    if (propWrapEl) propWrapEl.style.display = 'none';
  }
  if (modulesConfig.quest === false && questBtn) questBtn.style.display = 'none';
  if (modulesConfig.templates === false && templatesBtn) templatesBtn.style.display = 'none';
  if (modulesConfig.handbook === false && qmHandbookBtn) qmHandbookBtn.style.display = 'none';
}

document.addEventListener('DOMContentLoaded', () => {
  const settings = typeof bpmnSettings !== 'undefined' ? bpmnSettings : {};

  if (settings.admin) {
    const relocateAuthorMetabox = () => {
      const author = document.getElementById('authordiv');
      const side = document.getElementById('side-sortables');
      if (author && side && !side.contains(author)) {
        side.appendChild(author);
      }
    };
    relocateAuthorMetabox();
    setTimeout(relocateAuthorMetabox, 150);
    setTimeout(relocateAuthorMetabox, 600);
  }

  document.querySelectorAll('.ha-bpmn-editor-wrap').forEach((wrap) => {
    initAdminModeler(wrap, settings);
  });
});

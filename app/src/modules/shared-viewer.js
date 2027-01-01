/**
 * HA-BPMN-Manager: Shared Viewer & Modeler Utilities
 *
 * Shared helpers for SVG/PNG export, safe downloading, dynamic bpmn-js-i18n
 * dictionary loading, and default BPMN 2.0 XML template.
 *
 * @package HA_BPMN_Manager
 */

export const DEFAULT_BPMN_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
                  xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
                  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
                  id="Definitions_1"
                  targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_2" bpmnElement="StartEvent_1">
        <dc:Bounds x="179" y="99" width="36" height="36" />
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

// Dynamic translation loaders so only the active locale chunk is fetched.
const TRANSLATION_LOADERS = {
  de: () => import(/* webpackChunkName: "i18n-de" */ 'bpmn-js-i18n/translations/de.js'),
  es: () => import(/* webpackChunkName: "i18n-es" */ 'bpmn-js-i18n/translations/es.js'),
  fr: () => import(/* webpackChunkName: "i18n-fr" */ 'bpmn-js-i18n/translations/fr.js'),
  it: () => import(/* webpackChunkName: "i18n-it" */ 'bpmn-js-i18n/translations/it.js'),
  pt: () => import(/* webpackChunkName: "i18n-pt" */ 'bpmn-js-i18n/translations/pt.js'),
  pl: () => import(/* webpackChunkName: "i18n-pl" */ 'bpmn-js-i18n/translations/pl.js'),
  ru: () => import(/* webpackChunkName: "i18n-ru" */ 'bpmn-js-i18n/translations/ru.js'),
  ja: () => import(/* webpackChunkName: "i18n-ja" */ 'bpmn-js-i18n/translations/ja.js'),
  zh: () => import(/* webpackChunkName: "i18n-zh" */ 'bpmn-js-i18n/translations/zn.js'),
  zh_tw: () => import(/* webpackChunkName: "i18n-zh" */ 'bpmn-js-i18n/translations/zn.js'),
  en: () => import(/* webpackChunkName: "i18n-en" */ 'bpmn-js-i18n/translations/en.js')
};

const loadedDicts = { ar: {} };
let activeModelerLang = 'de';

export function setActiveModelerLang(lang) {
  activeModelerLang = lang || 'de';
}

export function resolveUiLanguage(settings = {}) {
  let stored = '';
  try {
    stored = typeof localStorage !== 'undefined' ? (localStorage.getItem('ha_bpmn_user_lang') || '') : '';
  } catch (_) {
    stored = '';
  }
  if (stored) {
    return stored;
  }
  if (settings.defaultLanguage && settings.defaultLanguage !== 'auto') {
    return settings.defaultLanguage;
  }
  if (settings.siteLanguage && settings.siteLanguage !== 'auto') {
    return settings.siteLanguage;
  }
  return settings.language || 'de';
}

export async function ensureTranslationDict(lang) {
  const normalized = String(lang || 'en').toLowerCase().replace('-', '_');
  const langKey = normalized.split('_')[0];
  const resolvedKey = TRANSLATION_LOADERS[normalized]
    ? normalized
    : (TRANSLATION_LOADERS[langKey] ? langKey : 'en');

  if (loadedDicts[resolvedKey]) {
    return loadedDicts[resolvedKey];
  }
  try {
    const mod = await TRANSLATION_LOADERS[resolvedKey]();
    loadedDicts[resolvedKey] = (mod && (mod.default || mod)) || {};
  } catch (err) {
    console.warn(`[HA-BPMN] Could not load translation dictionary "${resolvedKey}":`, err);
    loadedDicts[resolvedKey] = {};
  }
  return loadedDicts[resolvedKey];
}

export function customTranslate(template, replacements = {}) {
  const normalized = String(activeModelerLang || 'en').toLowerCase().replace('-', '_');
  const langKey = normalized.split('_')[0];
  const dict = loadedDicts[normalized] || loadedDicts[langKey] || loadedDicts.en || {};
  const translated = dict[template] || template;
  return translated.replace(/\{([^}]+)\}/g, (_, key) =>
    Object.prototype.hasOwnProperty.call(replacements, key) ? replacements[key] : `{${key}}`
  );
}

/**
 * Sanitizes a title for use as a downloaded filename.
 */
export function sanitizeFilename(title, extension) {
  const safeTitle = (title || 'diagram')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${safeTitle || 'diagram'}.${extension}`;
}

/**
 * Triggers a file download in the browser.
 */
export function downloadFile(content, filename, contentType) {
  let url;
  let shouldRevoke = false;
  if (typeof content === 'string' && content.startsWith('data:')) {
    url = content;
  } else {
    const blob = content instanceof Blob ? content : new Blob([content], { type: contentType });
    url = URL.createObjectURL(blob);
    shouldRevoke = true;
  }
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  if (shouldRevoke) {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Extracts SVG string directly from the DOM canvas element.
 */
export function getSvgFromCanvasEl(canvasEl) {
  if (!canvasEl) return null;
  const svgElement = canvasEl.querySelector('.djs-container > svg') || canvasEl.querySelector('svg');
  if (!svgElement) return null;
  const clone = svgElement.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  const serializer = new XMLSerializer();
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(clone);
}

/**
 * Extracts SVG from DOM and triggers download.
 */
export function extractSvgFromDom(canvasEl, diagramTitle) {
  const svgString = getSvgFromCanvasEl(canvasEl);
  if (svgString) {
    downloadFile(svgString, sanitizeFilename(diagramTitle, 'svg'), 'image/svg+xml');
  } else {
    console.warn('No SVG element found in canvas for export.');
  }
}

/**
 * Obtains the diagram SVG string from viewer/modeler or DOM fallback.
 */
export function getDiagramSvg(viewer, canvasEl) {
  if (viewer && typeof viewer.saveSVG === 'function') {
    return viewer.saveSVG().then(({ svg }) => svg).catch(() => getSvgFromCanvasEl(canvasEl));
  }
  return Promise.resolve(getSvgFromCanvasEl(canvasEl));
}

/**
 * Computes clamped PNG export dimensions so massive diagrams never exceed browser canvas limits.
 *
 * @param {number} rawWidth  SVG logical width.
 * @param {number} rawHeight SVG logical height.
 * @param {number} desiredScale Desired pixel scale (default 2).
 * @param {number} maxDim    Maximum allowed width/height in pixels (default 8192).
 * @return {{ width: number, height: number, scale: number }}
 */
export function computeSafePngDimensions(rawWidth, rawHeight, desiredScale = 2, maxDim = 8192) {
  const w = Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 1200;
  const h = Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : 800;
  const baseScale = Number.isFinite(desiredScale) && desiredScale > 0 ? desiredScale : 2;
  const maxAllowed = Math.max(256, Number.isFinite(maxDim) ? maxDim : 8192);

  let effectiveScale = baseScale;
  if (w * effectiveScale > maxAllowed) {
    effectiveScale = Math.min(effectiveScale, maxAllowed / w);
  }
  if (h * effectiveScale > maxAllowed) {
    effectiveScale = Math.min(effectiveScale, maxAllowed / h);
  }

  return {
    width: Math.max(1, Math.round(w * effectiveScale)),
    height: Math.max(1, Math.round(h * effectiveScale)),
    scale: effectiveScale
  };
}

/**
 * Exports an SVG string as a crisp, dimension-clamped PNG image.
 */
export function exportSvgToPng(svgString, filename, options = {}) {
  return new Promise((resolve, reject) => {
    if (!svgString) {
      return reject(new Error('No SVG content provided for PNG export'));
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    if (doc.querySelector('parsererror')) {
      return reject(new Error('Invalid SVG markup (parsererror)'));
    }
    const svgEl = doc.querySelector('svg');
    if (!svgEl) {
      return reject(new Error('Failed to parse SVG markup'));
    }

    const rawWidthAttr = String(svgEl.getAttribute('width') || '').trim();
    const rawHeightAttr = String(svgEl.getAttribute('height') || '').trim();
    let width = rawWidthAttr.endsWith('%') ? NaN : parseFloat(rawWidthAttr);
    let height = rawHeightAttr.endsWith('%') ? NaN : parseFloat(rawHeightAttr);
    const viewBox = svgEl.getAttribute('viewBox');

    if (viewBox) {
      const parts = viewBox.trim().split(/[\s,]+/).map(parseFloat);
      if (parts.length === 4 && parts.every(Number.isFinite)) {
        if (!Number.isFinite(width) || width <= 0) width = parts[2];
        if (!Number.isFinite(height) || height <= 0) height = parts[3];
      }
    }

    if ((!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) && options.fallbackEl) {
      try {
        const rect = options.fallbackEl.getBoundingClientRect();
        if ((!Number.isFinite(width) || width <= 0) && rect.width > 0) width = rect.width;
        if ((!Number.isFinite(height) || height <= 0) && rect.height > 0) height = rect.height;
      } catch (_) {}
    }

    if (!Number.isFinite(width) || width <= 0) width = 1200;
    if (!Number.isFinite(height) || height <= 0) height = 800;

    const dims = computeSafePngDimensions(width, height, options.scale || 2, options.maxDim || 8192);
    svgEl.setAttribute('width', String(width));
    svgEl.setAttribute('height', String(height));

    if (!svgEl.getAttribute('xmlns')) {
      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    if (!svgEl.getAttribute('xmlns:xlink')) {
      svgEl.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    }

    const cleanSvg = new XMLSerializer().serializeToString(svgEl);
    const svgBlob = new Blob([cleanSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = dims.width;
        canvas.height = dims.height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          return reject(new Error('Canvas 2D context not available'));
        }

        ctx.fillStyle = options.backgroundColor || '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);

        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob((blob) => {
            try {
              if (blob && blob.size > 0) {
                downloadFile(blob, filename, 'image/png');
                resolve(blob);
              } else {
                const dataUrl = canvas.toDataURL('image/png');
                if (!dataUrl || dataUrl === 'data:,') {
                  return reject(new Error('PNG export produced an empty image'));
                }
                downloadFile(dataUrl, filename, 'image/png');
                resolve(dataUrl);
              }
            } catch (cbErr) {
              reject(cbErr);
            }
          }, 'image/png');
        } else {
          const dataUrl = canvas.toDataURL('image/png');
          if (!dataUrl || dataUrl === 'data:,') {
            return reject(new Error('PNG export produced an empty image'));
          }
          downloadFile(dataUrl, filename, 'image/png');
          resolve(dataUrl);
        }
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load diagram SVG image for PNG rendering'));
    };

    img.src = url;
  });
}

/**
 * Throttled MutationObserver helper forcing all <button> inside a container to type="button".
 */
export function observeButtonTypes(wrap) {
  const sanitizeButtons = () => {
    wrap.querySelectorAll('button:not([type]), button[type="submit"]').forEach((btn) => {
      btn.setAttribute('type', 'button');
      btn.type = 'button';
    });
  };

  let rafPending = false;
  const observer = new MutationObserver(() => {
    if (rafPending) return;
    rafPending = true;
    const run = () => {
      rafPending = false;
      sanitizeButtons();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 0);
    }
  });
  observer.observe(wrap, { childList: true, subtree: true });
  sanitizeButtons();
  return observer;
}

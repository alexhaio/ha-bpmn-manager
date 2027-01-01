/**
 * HA-BPMN-Manager: Direct BPMN XML Code Editor & Mode Switcher
 *
 * Provides bidirectional switching between the visual bpmn-js modeler
 * and a syntax-highlighted XML code editor (using WordPress Core CodeMirror
 * when available, with a clean textarea fallback).
 *
 * @package HA_BPMN_Manager
 */

/**
 * Validates BPMN 2.0 XML on the client side before importing or saving.
 *
 * @param {string} xml      Candidate XML string.
 * @param {Object} messages Optional localized error messages.
 * @return {{ valid: boolean, xml?: string, error?: string }}
 */
export function validateBpmnXmlClient(xml, messages = {}) {
  const trimmed = typeof xml === 'string' ? xml.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      error: messages.xmlEmpty || 'XML content must not be empty.'
    };
  }

  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(trimmed)) {
    return {
      valid: false,
      error: messages.xmlUnsafeDecl || 'XML DOCTYPE and ENTITY declarations are not permitted.'
    };
  }

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(trimmed, 'application/xml');
      const parseError = doc.querySelector('parsererror');
      if (parseError) {
        const rawErr = (parseError.textContent || '').trim().split('\n')[0];
        return {
          valid: false,
          error: rawErr || messages.xmlSyntaxError || 'Invalid XML syntax.'
        };
      }
      if (!doc.documentElement || doc.documentElement.localName !== 'definitions') {
        return {
          valid: false,
          error: messages.xmlMissingDefinitions || 'Root element must be <bpmn:definitions>.'
        };
      }
      return { valid: true, xml: trimmed };
    } catch (err) {
      return {
        valid: false,
        error: (err && err.message) || messages.xmlSyntaxError || 'Invalid XML syntax.'
      };
    }
  }

  // Fallback for non-DOM environments
  if (!/<(?:[a-z0-9_-]+:)?definitions\b/i.test(trimmed)) {
    return {
      valid: false,
      error: messages.xmlMissingDefinitions || 'Root element must be <bpmn:definitions>.'
    };
  }

  return { valid: true, xml: trimmed };
}

/**
 * Formats BPMN XML with clean 2-space indentation while preserving CDATA sections,
 * comments, XML declarations, and text node content verbatim (including whitespace
 * and escaped/literal characters inside elements).
 *
 * @param {string} xml Raw XML string.
 * @return {string} Formatted XML string.
 */
export function formatXmlPretty(xml) {
  if (typeof xml !== 'string' || !xml.trim()) {
    return '';
  }

  // Tokenize into CDATA, comments, processing instructions, tags, and text nodes.
  const tokenRegex = /<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/?[a-zA-Z0-9_:-]+(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>|[^<]+/g;
  const rawTokens = xml.match(tokenRegex);
  if (!rawTokens) {
    return xml.trim();
  }

  // Filter out pure inter-tag whitespace text nodes while preserving meaningful text & CDATA.
  const tokens = rawTokens.filter((tok) => {
    if (tok.startsWith('<')) return true;
    return tok.trim().length > 0;
  });

  const lines = [];
  let indent = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    // Keep inline <open>text</open> or <open><![CDATA[...]]></open> on a single line.
    const isOpeningTag =
      /^<[a-zA-Z0-9_:-]+(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?>$/.test(token) &&
      !token.endsWith('/>');
    if (isOpeningTag && i + 2 < tokens.length) {
      const next = tokens[i + 1];
      const after = tokens[i + 2];
      const openNameMatch = token.match(/^<([a-zA-Z0-9_:-]+)/);
      const closeNameMatch = after.match(/^<\/([a-zA-Z0-9_:-]+)\s*>$/);
      const isInlineContent =
        next.startsWith('<![CDATA[') || !next.startsWith('<');
      if (
        openNameMatch &&
        closeNameMatch &&
        openNameMatch[1] === closeNameMatch[1] &&
        isInlineContent
      ) {
        lines.push('  '.repeat(indent) + token + next + after);
        i += 2;
        continue;
      }
    }

    const isClosing = /^<\/[^>]+>$/.test(token);
    const isSelfClosing =
      /\/>$/.test(token) ||
      /^<\?[\s\S]*\?>$/.test(token) ||
      /^<!--[\s\S]*-->$/.test(token) ||
      token.startsWith('<![CDATA[');

    if (isClosing) {
      indent = Math.max(0, indent - 1);
    }

    lines.push('  '.repeat(indent) + (token.startsWith('<') ? token : token.trim()));

    if (isOpeningTag && !isSelfClosing) {
      indent += 1;
    }
  }

  return lines.join('\n');
}

/**
 * Initializes the Visual <-> XML Code mode toggle and CodeMirror/textarea editor.
 *
 * @param {Object} opts
 * @return {Object|null} Controller API.
 */
export function initXmlCodeEditor({
  wrap,
  modeler,
  settings = {},
  majorHistory,
  syncXmlToForm,
  onDirty,
  onUndoRedoUpdate
}) {
  const visualBtn = wrap.querySelector('.ha-btn-mode-visual');
  const xmlBtn = wrap.querySelector('.ha-btn-mode-xml');
  const xmlWrapEl = wrap.querySelector('.ha-bpmn-xml-editor-wrap');
  const textareaEl = wrap.querySelector('.ha-bpmn-xml-code-editor');
  const statusEl = wrap.querySelector('.ha-bpmn-xml-status');
  const formatBtn = wrap.querySelector('.ha-btn-xml-format');
  const applyBtn = wrap.querySelector('.ha-btn-xml-apply');
  const canvasEl = wrap.querySelector('.ha-bpmn-canvas');
  const propWrapEl = wrap.querySelector('.ha-bpmn-properties-panel-wrap');

  if (!visualBtn || !xmlBtn || !xmlWrapEl || !textareaEl) {
    return null;
  }

  const i18n = settings.i18n || {};
  let activeMode = 'visual';
  let hasXmlEdits = false;
  let cmInstance = null;
  let suppressChangeEvent = false;
  let validateTimer = null;
  let isSwitching = false;

  const canvasOnlySelectors = [
    '.history-controls button',
    '.nav-controls button',
    '.ha-btn-autolayout',
    '.ha-btn-search',
    '.ha-btn-toggle-properties'
  ];

  // Initialize WordPress Core CodeMirror for XML syntax highlighting if available
  if (typeof window !== 'undefined' && window.wp && window.wp.codeEditor && settings.codeEditorSettings) {
    try {
      const baseCfg = settings.codeEditorSettings;
      const mergedCfg = {
        ...baseCfg,
        codemirror: {
          ...(baseCfg.codemirror || {}),
          mode: 'application/xml',
          lineNumbers: true,
          indentUnit: 2,
          tabSize: 2,
          indentWithTabs: false,
          autoCloseTags: true,
          matchBrackets: true,
          lineWrapping: false
        }
      };
      const initialized = window.wp.codeEditor.initialize(textareaEl, mergedCfg);
      if (initialized && initialized.codemirror) {
        cmInstance = initialized.codemirror;
      }
    } catch (err) {
      console.warn('[HA-BPMN] CodeMirror initialization fallback to textarea:', err);
    }
  }

  const getValue = () => (cmInstance ? cmInstance.getValue() : textareaEl.value);

  const setValue = (val) => {
    suppressChangeEvent = true;
    try {
      if (cmInstance) {
        cmInstance.setValue(val || '');
      } else {
        textareaEl.value = val || '';
      }
    } finally {
      suppressChangeEvent = false;
    }
  };

  const renderStatus = (result) => {
    if (!statusEl) return;
    statusEl.classList.remove('is-valid', 'is-invalid');
    if (result.valid) {
      statusEl.classList.add('is-valid');
      statusEl.textContent = '✓ ' + (i18n.xmlValid || 'Valid BPMN 2.0 XML');
    } else {
      statusEl.classList.add('is-invalid');
      statusEl.textContent = '✕ ' + (result.error || i18n.xmlSyntaxError || 'Invalid XML syntax.');
    }
  };

  const handleEditorChange = () => {
    if (suppressChangeEvent) return;
    hasXmlEdits = true;
    if (typeof onDirty === 'function') {
      onDirty();
    }
    clearTimeout(validateTimer);
    validateTimer = setTimeout(() => {
      renderStatus(validateBpmnXmlClient(getValue(), i18n));
    }, 250);
  };

  if (cmInstance) {
    cmInstance.on('change', handleEditorChange);
  } else {
    textareaEl.addEventListener('input', handleEditorChange);
    textareaEl.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textareaEl.selectionStart;
        const end = textareaEl.selectionEnd;
        const val = textareaEl.value;
        textareaEl.value = val.substring(0, start) + '  ' + val.substring(end);
        textareaEl.selectionStart = textareaEl.selectionEnd = start + 2;
        handleEditorChange();
      }
    });
  }

  const updateModeUi = (mode) => {
    const isXml = mode === 'xml';
    visualBtn.classList.toggle('active', !isXml);
    visualBtn.setAttribute('aria-pressed', isXml ? 'false' : 'true');
    xmlBtn.classList.toggle('active', isXml);
    xmlBtn.setAttribute('aria-pressed', isXml ? 'true' : 'false');
    wrap.classList.toggle('ha-bpmn-mode-xml-active', isXml);

    xmlWrapEl.style.display = isXml ? 'flex' : 'none';
    if (canvasEl) {
      canvasEl.style.display = isXml ? 'none' : '';
    }
    if (isXml && propWrapEl && !propWrapEl.classList.contains('collapsed')) {
      propWrapEl.classList.add('collapsed');
    }

    // Actually disable canvas-only toolbar buttons while in XML mode
    canvasOnlySelectors.forEach((sel) => {
      wrap.querySelectorAll(sel).forEach((btn) => {
        if (isXml) {
          btn.dataset.haWasDisabled = btn.disabled ? '1' : '0';
          btn.disabled = true;
          btn.setAttribute('aria-disabled', 'true');
        } else {
          btn.disabled = btn.dataset.haWasDisabled === '1';
          btn.removeAttribute('aria-disabled');
          delete btn.dataset.haWasDisabled;
        }
      });
    });

    if (!isXml && typeof onUndoRedoUpdate === 'function') {
      onUndoRedoUpdate();
    }
  };

  const switchToXmlMode = async () => {
    if (activeMode === 'xml' || isSwitching) return activeMode === 'xml';
    isSwitching = true;
    try {
      const { xml } = await modeler.saveXML({ format: true });
      setValue(xml || '');
      hasXmlEdits = false;
      activeMode = 'xml';
      updateModeUi('xml');
      renderStatus(validateBpmnXmlClient(xml || '', i18n));
      if (cmInstance) {
        const refresh = () => {
          cmInstance.refresh();
          cmInstance.focus();
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(refresh);
        } else {
          setTimeout(refresh, 0);
        }
      } else {
        textareaEl.focus();
      }
      return true;
    } catch (err) {
      console.warn('[HA-BPMN] Failed to switch to XML mode:', err);
      return false;
    } finally {
      isSwitching = false;
    }
  };

  const switchToVisualMode = async () => {
    if (activeMode === 'visual' || isSwitching) return activeMode === 'visual';
    isSwitching = true;
    try {
      const check = validateBpmnXmlClient(getValue(), i18n);
      renderStatus(check);
      if (!check.valid) {
        return false;
      }

      // Make canvas visible BEFORE importXML/zoom so SVGMatrix never divides by 0x0 viewport
      updateModeUi('visual');
      try {
        modeler.get('canvas').resized();
      } catch (_) {}

      if (hasXmlEdits) {
        try {
          if (majorHistory) {
            const { xml: prevXml } = await modeler.saveXML({ format: true });
            majorHistory.past.push(prevXml);
            majorHistory.future = [];
          }
          await modeler.importXML(check.xml);
          const canvas = modeler.get('canvas');
          canvas.resized();
          if (!canvasEl || (canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0)) {
            canvas.zoom('fit-viewport', 'auto');
          }
          if (typeof syncXmlToForm === 'function') {
            syncXmlToForm();
          }
          if (typeof onDirty === 'function') {
            onDirty();
          }
          if (typeof onUndoRedoUpdate === 'function') {
            onUndoRedoUpdate();
          }
        } catch (err) {
          updateModeUi('xml');
          if (cmInstance) {
            cmInstance.refresh();
          }
          renderStatus({
            valid: false,
            error: (err && err.message) || i18n.importError || 'Failed to import BPMN diagram.'
          });
          return false;
        }
      }

      hasXmlEdits = false;
      activeMode = 'visual';
      return true;
    } finally {
      isSwitching = false;
    }
  };

  visualBtn.addEventListener('click', (e) => {
    e.preventDefault();
    switchToVisualMode();
  });

  xmlBtn.addEventListener('click', (e) => {
    e.preventDefault();
    switchToXmlMode();
  });

  if (applyBtn) {
    applyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      switchToVisualMode();
    });
  }

  if (formatBtn) {
    formatBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const check = validateBpmnXmlClient(getValue(), i18n);
      renderStatus(check);
      if (!check.valid) {
        return;
      }
      const formatted = formatXmlPretty(check.xml);
      if (formatted && formatted !== getValue()) {
        setValue(formatted);
        hasXmlEdits = true;
        if (typeof onDirty === 'function') {
          onDirty();
        }
      }
    });
  }

  return {
    isXmlMode: () => activeMode === 'xml',
    getValue,
    validateCurrent: () => validateBpmnXmlClient(getValue(), i18n),
    switchToXmlMode,
    switchToVisualMode
  };
}

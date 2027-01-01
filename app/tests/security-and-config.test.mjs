/**
 * Unit Tests for HTML/URL Sanitization, Node-safe UI Modules, and Certificate Configuration.
 *
 * @package HA_BPMN_Manager
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  escapeHtml,
  sanitizeHexColor,
  sanitizeMediaUrl
} from '../src/modules/escape-html.js';
import { showCertificateModal } from '../src/modules/quest/certificate.js';
import { isQuestDiagram } from '../src/modules/is-quest-diagram.js';
import { createForkMustMergeRule, wrapBpmnlintConfig } from '../src/modules/quest/custom-lint-rules.js';
import { formatXmlPretty } from '../src/modules/xml-editor.js';
import { computeSafePngDimensions } from '../src/modules/shared-viewer.js';

test('Security Helpers - escapeHtml', () => {
  assert.strictEqual(escapeHtml(null), '');
  assert.strictEqual(escapeHtml(undefined), '');
  assert.strictEqual(
    escapeHtml('<script>alert("xss&\'1")</script>'),
    '&lt;script&gt;alert(&quot;xss&amp;&#39;1&quot;)&lt;/script&gt;'
  );
  assert.strictEqual(escapeHtml(42), '42');
});

test('Security Helpers - sanitizeHexColor', () => {
  assert.strictEqual(sanitizeHexColor('#1e293b'), '#1e293b');
  assert.strictEqual(sanitizeHexColor('  #ABC  '), '#ABC');
  assert.strictEqual(sanitizeHexColor('#123456ff'), '#123456ff');
  assert.strictEqual(sanitizeHexColor('red" onload="alert(1)', '#bf953f'), '#bf953f');
  assert.strictEqual(sanitizeHexColor('javascript:alert(1)', '#000000'), '#000000');
  assert.strictEqual(sanitizeHexColor(null), '#bf953f');
});

test('Security Helpers - sanitizeMediaUrl', () => {
  assert.strictEqual(sanitizeMediaUrl('https://example.com/logo.png'), 'https://example.com/logo.png');
  assert.strictEqual(sanitizeMediaUrl('/wp-content/uploads/seal.png'), '/wp-content/uploads/seal.png');
  assert.strictEqual(
    sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo='),
    'data:image/png;base64,iVBORw0KGgo='
  );
  assert.strictEqual(sanitizeMediaUrl('//evil.example.com/a.png'), '');
  assert.strictEqual(sanitizeMediaUrl('javascript:alert(1)'), '');
  assert.strictEqual(sanitizeMediaUrl('data:image/svg+xml,<svg onload="alert(1)"/>'), '');
  assert.strictEqual(sanitizeMediaUrl('   '), '');
});

test('isQuestDiagram - lightweight detector', () => {
  assert.strictEqual(isQuestDiagram('<bpmn:process id="Process_BpmnQuest" />'), true);
  assert.strictEqual(isQuestDiagram('<bpmn:startEvent id="StartEvent_Quest" />'), true);
  assert.strictEqual(isQuestDiagram('<bpmn:process id="Process_Approval" />'), false);
  assert.strictEqual(isQuestDiagram(''), false);
});

test('Custom bpmnlint Rule - fork-must-merge detects XOR->AND deadlock', () => {
  const xorSplit = { id: 'GW_Xor', $type: 'bpmn:ExclusiveGateway', incoming: [], outgoing: [{}, {}] };
  const taskA = { id: 'Task_A', $type: 'bpmn:Task', incoming: [{ sourceRef: xorSplit }], outgoing: [{}] };
  const taskB = { id: 'Task_B', $type: 'bpmn:Task', incoming: [{ sourceRef: xorSplit }], outgoing: [{}] };
  const andJoin = {
    id: 'GW_AndJoin',
    $type: 'bpmn:ParallelGateway',
    incoming: [{ sourceRef: taskA }, { sourceRef: taskB }],
    outgoing: [{}]
  };

  const reports = [];
  const rule = createForkMustMergeRule();
  rule.check(andJoin, { report: (id, msg) => reports.push({ id, msg }) });
  assert.strictEqual(reports.length, 1);
  assert.strictEqual(reports[0].id, 'GW_AndJoin');

  // Balanced AND-split -> AND-join must NOT report an error
  const andSplit = { id: 'GW_AndSplit', $type: 'bpmn:ParallelGateway', incoming: [], outgoing: [{}, {}] };
  const okA = { id: 'Task_OK_A', $type: 'bpmn:Task', incoming: [{ sourceRef: andSplit }], outgoing: [{}] };
  const okB = { id: 'Task_OK_B', $type: 'bpmn:Task', incoming: [{ sourceRef: andSplit }], outgoing: [{}] };
  const okJoin = {
    id: 'GW_AndJoinOk',
    $type: 'bpmn:ParallelGateway',
    incoming: [{ sourceRef: okA }, { sourceRef: okB }],
    outgoing: [{}]
  };
  const okReports = [];
  rule.check(okJoin, { report: (id, msg) => okReports.push({ id, msg }) });
  assert.strictEqual(okReports.length, 0);

  // Wrapper adds fork-must-merge to rules map
  const wrapped = wrapBpmnlintConfig({
    resolver: { resolveRule: () => ({ check() {} }), resolveConfig: () => ({}) },
    config: { rules: { 'no-disconnected': 'error' } }
  });
  assert.strictEqual(wrapped.config.rules['fork-must-merge'], 'error');
  assert.ok(typeof wrapped.resolver.resolveRule('bpmnlint', 'fork-must-merge').check === 'function');
});

test('XML Editor - formatXmlPretty preserves CDATA verbatim', () => {
  const raw = '<?xml version="1.0"?><bpmn:definitions id="D1"><bpmn:process id="P1"><bpmn:documentation><![CDATA[Line 1   <keep>  \nLine 2]]></bpmn:documentation></bpmn:process></bpmn:definitions>';
  const formatted = formatXmlPretty(raw);
  assert.ok(formatted.includes('<![CDATA[Line 1   <keep>  \nLine 2]]>'), 'CDATA content must remain untouched');
  assert.ok(formatted.includes('\n  <bpmn:process id="P1">'), 'Nested tags should be indented');
});

test('Shared Viewer - computeSafePngDimensions clamps massive diagrams', () => {
  const normal = computeSafePngDimensions(1000, 600, 2, 8192);
  assert.strictEqual(normal.width, 2000);
  assert.strictEqual(normal.height, 1200);

  const huge = computeSafePngDimensions(10000, 5000, 2, 8192);
  assert.ok(huge.width <= 8192 && huge.height <= 8192, 'Massive diagram must clamp inside maxDim');
  assert.strictEqual(huge.width, 8192);
  assert.strictEqual(huge.height, 4096);
});

test('Certificate Modal - escapes XSS, defines #inceptorGrad, normalizes themes, and respects isPreview', () => {
  const appended = [];
  const createEl = (tag) => ({
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    innerHTML: '',
    remove() {},
    querySelector() {
      return { addEventListener() {} };
    },
    addEventListener() {}
  });

  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;

  let fetchCalled = false;
  globalThis.window = { haBpmnSettings: {} };
  globalThis.document = {
    getElementById: () => null,
    createElement: createEl,
    addEventListener() {},
    removeEventListener() {},
    body: {
      appendChild(node) {
        appended.push(node);
      }
    }
  };
  globalThis.fetch = () => {
    fetchCalled = true;
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  };

  try {
    showCertificateModal({
      userName: '<img src=x onerror=alert(1)>',
      xp: 1800,
      lang: 'de',
      isPreview: true,
      completedChaptersCount: 6,
      totalChaptersCount: 6,
      completedChallenges: ['c1', 'c2'],
      certConfig: {
        colorTheme: 'emerald_green',
        customColor: 'not-a-color" onclick="alert(1)',
        signerName: '<b>Evil</b>',
        sealImage: 'javascript:alert(1)',
        watermarkImage: 'https://example.com/wm.png'
      }
    });

    assert.strictEqual(appended.length, 1);
    assert.strictEqual(fetchCalled, false, 'Preview mode must NOT POST to credentials/issue API');

    const html = appended[0].innerHTML;
    assert.ok(html.includes('id="inceptorGrad"'), 'Tier-1 #inceptorGrad gradient must be defined');
    assert.ok(!html.includes('<img src=x'), 'XSS payload in userName must be escaped');
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'Escaped userName appears safely');
    assert.ok(html.includes('&lt;b&gt;Evil&lt;/b&gt;'), 'Signer name HTML is escaped');
    assert.ok(!html.includes('javascript:alert(1)'), 'Unsafe seal URL is stripped');
    assert.ok(html.includes('https://example.com/wm.png'), 'Safe HTTPS watermark URL is preserved');
    assert.ok(html.includes('#059669'), 'emerald_green theme maps to emerald stroke color');
  } finally {
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
    globalThis.fetch = originalFetch;
  }
});

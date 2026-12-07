/**
 * Unit Tests for BPMN XML Code Editor Validation & Formatting.
 *
 * @package HA_BPMN_Manager
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { validateBpmnXmlClient, formatXmlPretty } from '../src/modules/xml-editor.js';

test('XML Editor - validateBpmnXmlClient', async (t) => {
  await t.test('accepts valid BPMN 2.0 XML', () => {
    const valid = '<?xml version="1.0" encoding="UTF-8"?><bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Def_1"><bpmn:process id="P_1"/></bpmn:definitions>';
    const res = validateBpmnXmlClient(valid);
    assert.strictEqual(res.valid, true);
    assert.ok(res.xml.includes('<bpmn:definitions'));
  });

  await t.test('rejects empty XML', () => {
    const res = validateBpmnXmlClient('   ');
    assert.strictEqual(res.valid, false);
    assert.ok(res.error);
  });

  await t.test('rejects DOCTYPE and ENTITY declarations (XXE guard)', () => {
    const doctype = '<?xml version="1.0"?><!DOCTYPE foo><bpmn:definitions id="D1"/>';
    const entity = '<?xml version="1.0"?><!ENTITY xxe "bad"><bpmn:definitions id="D1"/>';
    assert.strictEqual(validateBpmnXmlClient(doctype).valid, false);
    assert.strictEqual(validateBpmnXmlClient(entity).valid, false);
  });

  await t.test('rejects XML without definitions root element', () => {
    const res = validateBpmnXmlClient('<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>');
    assert.strictEqual(res.valid, false);
  });
});

test('XML Editor - formatXmlPretty', () => {
  const compact = '<?xml version="1.0" encoding="UTF-8"?><bpmn:definitions id="D1"><bpmn:process id="P1"><bpmn:startEvent id="S1"/><bpmn:documentation>Hello</bpmn:documentation></bpmn:process></bpmn:definitions>';
  const formatted = formatXmlPretty(compact);
  const lines = formatted.split('\n');
  assert.ok(lines.length >= 6);
  assert.strictEqual(lines[0], '<?xml version="1.0" encoding="UTF-8"?>');
  assert.strictEqual(lines[1], '<bpmn:definitions id="D1">');
  assert.strictEqual(lines[2], '  <bpmn:process id="P1">');
  assert.strictEqual(lines[3], '    <bpmn:startEvent id="S1"/>');
  assert.strictEqual(lines[4], '    <bpmn:documentation>Hello</bpmn:documentation>');
  assert.strictEqual(lines[5], '  </bpmn:process>');
  assert.strictEqual(lines[6], '</bpmn:definitions>');
});

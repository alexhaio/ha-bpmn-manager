/**
 * HA-BPMN-Manager: Lightweight Quest Diagram Detector
 *
 * Extracted from templates.js so the admin modeler entry point can detect
 * Quest diagrams without statically bundling all 31 translation XML payloads.
 *
 * @package HA_BPMN_Manager
 */

/**
 * Checks if a given BPMN XML represents the BPMN-Quest learning scenario.
 *
 * @param {string} xml BPMN 2.0 XML string.
 * @return {boolean}
 */
export function isQuestDiagram(xml) {
  if (!xml || typeof xml !== 'string') return false;
  return xml.includes('Process_BpmnQuest') ||
         xml.includes('Definitions_BpmnQuest') ||
         xml.includes('Collaboration_BpmnQuest') ||
         xml.includes('StartEvent_Quest');
}

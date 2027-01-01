/**
 * HA-BPMN-Manager: Custom bpmnlint Rules
 *
 * Provides additional BPMN validation rules (such as fork-must-merge deadlock
 * detection) layered on top of the packed bpmnlint bundle without modifying
 * generated files.
 *
 * @package HA_BPMN_Manager
 */

/**
 * Detects XOR-Split -> ParallelGateway (AND-Join) deadlock mismatches:
 * a parallel gateway with >=2 incoming flows whose ancestors share an upstream
 * exclusive/inclusive split without an intervening matching merge.
 */
export function createForkMustMergeRule() {
  return {
    check(node, reporter) {
      if (!node || node.$type !== 'bpmn:ParallelGateway') {
        return;
      }

      const incoming = Array.isArray(node.incoming) ? node.incoming : [];
      if (incoming.length < 2) {
        return;
      }

      // Collect upstream ancestors (excluding parallel forks) for each incoming branch.
      const collectBranchAncestors = (startFlow) => {
        const visited = new Set();
        const xorSplits = new Map();
        const queue = [];

        if (startFlow && startFlow.sourceRef) {
          queue.push({ el: startFlow.sourceRef, depth: 1 });
        }

        while (queue.length > 0) {
          const { el, depth } = queue.shift();
          if (!el || !el.id || visited.has(el.id)) continue;
          visited.add(el.id);

          const outCount = Array.isArray(el.outgoing) ? el.outgoing.length : 0;
          const inCount = Array.isArray(el.incoming) ? el.incoming.length : 0;

          // An exclusive/inclusive gateway with >=2 outgoing flows splitting paths.
          if (
            (el.$type === 'bpmn:ExclusiveGateway' || el.$type === 'bpmn:InclusiveGateway') &&
            outCount >= 2
          ) {
            xorSplits.set(el.id, { el, depth });
            continue;
          }

          // Stop crossing an already matched parallel split (balanced AND-fork -> AND-join).
          if (el.$type === 'bpmn:ParallelGateway' && outCount >= 2) {
            continue;
          }

          // Stop at an intervening exclusive/inclusive merge that already reconciles branches.
          if (
            (el.$type === 'bpmn:ExclusiveGateway' || el.$type === 'bpmn:InclusiveGateway') &&
            inCount >= 2 &&
            outCount === 1
          ) {
            continue;
          }

          if (Array.isArray(el.incoming)) {
            for (const flow of el.incoming) {
              if (flow && flow.sourceRef) {
                queue.push({ el: flow.sourceRef, depth: depth + 1 });
              }
            }
          }
        }

        return xorSplits;
      };

      const branchMaps = incoming.map(collectBranchAncestors);
      const firstMap = branchMaps[0];
      if (!firstMap || firstMap.size === 0) {
        return;
      }

      for (const [splitId, info] of firstMap.entries()) {
        const sharedByMultiple = branchMaps.filter((m) => m.has(splitId)).length >= 2;
        if (sharedByMultiple) {
          const splitType = info.el.$type === 'bpmn:InclusiveGateway' ? 'OR' : 'XOR';
          reporter.report(
            node.id,
            `Deadlock risk: ${splitType} split <${splitId}> merges into parallel AND join <${node.id}>. Use a matching ${splitType} gateway to merge.`
          );
          return;
        }
      }
    }
  };
}

/**
 * Wraps a packed bpmnlint config to add custom HA-BPMN rules cleanly.
 *
 * @param {Object} baseConfig Original bpmnlint config bundle.
 * @return {Object} Extended bpmnlint config.
 */
export function wrapBpmnlintConfig(baseConfig) {
  if (!baseConfig || !baseConfig.resolver || !baseConfig.config) {
    return baseConfig;
  }

  const baseResolver = baseConfig.resolver;
  const customRules = {
    'fork-must-merge': createForkMustMergeRule
  };

  const extendedResolver = {
    resolveRule(pkg, ruleName) {
      if (pkg === 'bpmnlint' && Object.prototype.hasOwnProperty.call(customRules, ruleName)) {
        return customRules[ruleName]();
      }
      if (typeof baseResolver.resolveRule === 'function') {
        return baseResolver.resolveRule(pkg, ruleName);
      }
      throw new Error(`cannot resolve rule <${ruleName}> in <${pkg}>`);
    },
    resolveConfig(pkg, configName) {
      if (typeof baseResolver.resolveConfig === 'function') {
        return baseResolver.resolveConfig(pkg, configName);
      }
      throw new Error(`cannot resolve config <${configName}> in <${pkg}>`);
    }
  };

  return {
    ...baseConfig,
    resolver: extendedResolver,
    config: {
      ...baseConfig.config,
      rules: {
        ...(baseConfig.config.rules || {}),
        'fork-must-merge': 'error'
      }
    }
  };
}

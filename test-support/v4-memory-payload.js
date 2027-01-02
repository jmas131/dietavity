'use strict';

const vm = require('node:vm');
const assert = require('node:assert/strict');

module.exports = function v4MemoryPayload(expression, claimed, formatted, executionId) {
  const episode = { feature_enabled: false, free_consumed: false, free_episode_inbound_id: null,
    grandfathered_trial_active: false, paid_active: false };
  const serialized = vm.runInNewContext(expression.slice(3, -2), {
    JSON,
    $execution: { id: executionId },
    $json: { ...formatted, commercial_candidate: false, proactive_outcome: 'open', proactive_outcome_status: 'valid' },
    $: name => {
      if (name === 'Build V4 Conversation Engine Request') return { item: { json: { commercial_episode: episode } } };
      assert.equal(name, 'Claim Next Session Inbound');
      return { item: { json: claimed } };
    },
  });
  // Exercise the original V4 memory RPC with its exact closed contract.
  // The current n8n expression also supplies fields consumed by later wrappers.
  const {
    commercial_access_snapshot, commercial_candidate, proactive_outcome, proactive_outcome_status, ...memory
  } = JSON.parse(serialized);
  assert.deepEqual(commercial_access_snapshot, episode);
  assert.equal(commercial_candidate, false);
  assert.equal(proactive_outcome, 'open');
  assert.equal(proactive_outcome_status, 'valid');
  return memory;
};

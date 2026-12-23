'use strict';

// This module is deliberately deterministic. The V4 model may describe the
// current turn using the closed semantic vocabulary, but it never authorizes
// access, consumption, payment, or an offer.
const INTERACTIONS = Object.freeze(['new_food_decision', 'same_episode_refinement', 'clarification', 'commercial', 'social', 'safety', 'uncertain']);
const GUIDANCE = Object.freeze(['substantive', 'none', 'uncertain']);
const RELATIONS = Object.freeze(['new', 'original_episode', 'none', 'unknown']);
const SAFETY = Object.freeze(['none', 'medical_only', 'mixed']);

function validSemantics(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === 4
    && INTERACTIONS.includes(value.interaction)
    && GUIDANCE.includes(value.food_guidance)
    && RELATIONS.includes(value.episode_relation)
    && SAFETY.includes(value.safety_scope)
    && !Object.keys(value).some(key => !['interaction', 'food_guidance', 'episode_relation', 'safety_scope'].includes(key));
}

function decide({ enabled = false, access = {}, semantics }) {
  if (!validSemantics(semantics)) return Object.freeze({ action: 'clarify', consume_candidate: false, offer_candidate: false, deliver_generated_food: false, safety_only: false });
  if (!enabled) return Object.freeze({ action: 'legacy', consume_candidate: false, offer_candidate: false, deliver_generated_food: true, safety_only: false });
  const paid = access.paid_active === true || access.grandfathered_trial_active === true;
  const freeConsumed = access.free_consumed === true;
  const isSafetyOnly = semantics.safety_scope === 'medical_only';
  const newFood = semantics.interaction === 'new_food_decision' && semantics.food_guidance === 'substantive' && semantics.episode_relation === 'new';
  const refinement = semantics.interaction === 'same_episode_refinement' && semantics.episode_relation === 'original_episode' && access.free_episode_inbound_id;
  if (isSafetyOnly) return Object.freeze({ action: 'safety', consume_candidate: false, offer_candidate: false, deliver_generated_food: true, safety_only: true });
  if (['commercial', 'social'].includes(semantics.interaction) || semantics.interaction === 'clarification') return Object.freeze({ action: 'allow_nonfood', consume_candidate: false, offer_candidate: false, deliver_generated_food: true, safety_only: false });
  if (paid || refinement) return Object.freeze({ action: 'allow_food', consume_candidate: false, offer_candidate: false, deliver_generated_food: true, safety_only: false });
  if (!freeConsumed && newFood) return Object.freeze({ action: 'free_episode', consume_candidate: true, offer_candidate: true, deliver_generated_food: true, safety_only: false });
  if (semantics.interaction === 'uncertain' || semantics.episode_relation === 'unknown') return Object.freeze({ action: 'clarify', consume_candidate: false, offer_candidate: false, deliver_generated_food: false, safety_only: false });
  return Object.freeze({ action: 'paywall', consume_candidate: false, offer_candidate: false, deliver_generated_food: false, safety_only: semantics.safety_scope === 'mixed' });
}

module.exports = Object.freeze({ INTERACTIONS, GUIDANCE, RELATIONS, SAFETY, validSemantics, decide });

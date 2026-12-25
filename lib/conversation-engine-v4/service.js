'use strict';

const { buildRequest, validateModelOutput, buildResponse } = require('./contracts');
const { createPrimaryConversationLlmClient } = require('./llm-client');
const { decide } = require('../commercial-episode-policy');

const PAYWALL_CLARIFICATION = 'Puedo ayudarte con dudas de seguridad o con esta recomendación que ya estamos afinando. Para una nueva decisión de comida, el acceso requiere activación.';
const EPISODE_CLARIFICATION = 'Para ayudarte bien, ¿esta duda es sobre la recomendación anterior o es una decisión nueva de comida?';
const SAFETY_FALLBACK = 'Para esa decisión de salud o medicamento, consulta a la persona profesional que lleva tu tratamiento.';

function createConversationEngineV4({ llmClient = createPrimaryConversationLlmClient() } = {}) {
  if (!llmClient || typeof llmClient.generate !== 'function' || !llmClient.configuration?.model) throw new TypeError('V4_LLM_CLIENT_INVALID');
  return Object.freeze({
    async resolve(input) {
      const request = buildRequest(input);
      const output = validateModelOutput(await llmClient.generate(request));
      const policy = decide({ enabled: request.commercial_episode.feature_enabled, access: request.commercial_episode, originalEpisodeContext: request.original_episode_context, semantics: output.episode_semantics });
      // The model response is never substring-split. Under a restricted mixed
      // request, only a separately structured safety field would be usable; the
      // current v1 fallback is deterministic safety wording.
      const response = policy.action === 'paywall' || policy.action === 'clarify'
        ? (policy.safety_only ? SAFETY_FALLBACK : policy.action === 'clarify' ? EPISODE_CLARIFICATION : PAYWALL_CLARIFICATION)
        : output.response;
      return buildResponse({ request, model: llmClient.configuration.model, output: { ...output, response }, commercialCandidate: policy.consume_candidate });
    },
  });
}

module.exports = Object.freeze({ createConversationEngineV4 });

\set ON_ERROR_STOP on
\pset pager off
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='10s';
SET LOCAL TIME ZONE 'UTC';
-- Check the psql client target. A container can see the bridge IP internally.
SELECT current_database()='wa97c_sandbox'
       AND :'HOST'='127.0.0.1' AND :'PORT'='55432'
       AND coalesce(current_setting('app.wa97c_disposable',true),'')='wa97c' AS isolated
\gset
\if :isolated
\else
  \echo 'STOP: designated local sandbox required'
  SELECT CAST('wrong sandbox, refusing evidence read' AS integer);
\endif

-- No customer identifiers, message bodies, payment URLs, SIDs or raw provider objects.
SELECT count(*) AS attempts, count(*) FILTER (WHERE live OR checkout_id !~ '^cs_test_') AS unsafe,
       count(*) FILTER (WHERE phase='review' OR review_reason IS NOT NULL) AS operator_review,
       count(*) FILTER (WHERE lease IS NOT NULL AND due_at<now()) AS overdue_leases
FROM public.wa_checkout_attempts;

SELECT left(id::text,8) AS tag,phase,method,tries,due_at,payment_deadline,review_reason,
       checkout_id IS NOT NULL AS session_bound, event_cursor IS NOT NULL AS paging,
       activated_at IS NOT NULL AS activated,refund_reference IS NOT NULL AS refunded,
       confirmation_state
FROM public.wa_checkout_attempts ORDER BY created_at;

-- These exception queries must return zero rows, including after replay.
SELECT 'overlap' AS violation,count(*) AS n FROM public.wa_checkout_attempts
WHERE phase IN ('creating','waiting','review') GROUP BY session_id HAVING count(*)>1;
SELECT 'reused_provider_evidence' AS violation,count(*) AS n
FROM public.wa_checkout_attempts a CROSS JOIN LATERAL
  (VALUES (a.checkout_id),(a.intent_id),(a.charge_id),(a.success_event),(a.refund_reference)) v(ref)
WHERE v.ref IS NOT NULL GROUP BY v.ref HAVING count(*)>1;
SELECT 'duplicate_ledger_key' AS violation,count(*) AS n FROM public.messages
WHERE idempotency_key LIKE 'wa90:%' GROUP BY idempotency_key HAVING count(*)>1;
SELECT 'duplicate_sid' AS violation,count(*) AS n FROM public.messages
WHERE provider_message_sid IS NOT NULL GROUP BY provider,provider_message_sid HAVING count(*)>1;

SELECT left(a.id::text,8) AS tag,a.phase,a.stripe_succeeded_at,a.activated_at,a.refunded_at,
       g.status,g.starts_at,g.ends_at,g.revoked_at,access.paid_active,
       CASE WHEN a.phase='paid' THEN coalesce(
         g.kind='paid_90_day' AND g.session_id=a.session_id AND g.starts_at=a.activated_at
         AND g.ends_at-g.starts_at=interval '2160 hours'
         AND a.stripe_succeeded_at<=a.activated_at AND a.success_event IS NOT NULL
         AND a.method IN ('card','oxxo') AND a.checkout_id LIKE 'cs_test_%' AND NOT a.live
         AND CASE WHEN a.refund_reference IS NULL THEN a.refunded_at IS NULL AND g.revoked_at IS NULL
             AND g.status='active' AND g.ends_at>now()
           ELSE g.status='revoked' AND g.revoked_at=a.refunded_at AND a.refunded_at IS NOT NULL END,false)
       ELSE g.id IS NULL AND a.activated_at IS NULL AND a.refund_reference IS NULL END AS grant_ok
FROM public.wa_checkout_attempts a
LEFT JOIN public.commercial_entitlements g ON g.source_reference='wa90:'||a.id
CROSS JOIN LATERAL public.read_conversation_commercial_episode(a.session_id,a.user_id) access
ORDER BY a.created_at;
SELECT 'orphaned_or_extra_grant' AS violation FROM public.commercial_entitlements g
LEFT JOIN public.wa_checkout_attempts a ON g.source_reference='wa90:'||a.id
WHERE g.source_reference LIKE 'wa90:%' AND (a.id IS NULL OR g.kind<>'paid_90_day');

SELECT left(a.id::text,8) AS tag,
       count(*) FILTER (WHERE m.metadata->>'wa_notice'='link') AS links,
       count(DISTINCT m.in_reply_to_id) FILTER (WHERE m.metadata->>'wa_notice'='link') AS requests,
       count(*) FILTER (WHERE m.metadata->>'wa_notice'='confirmation') AS confirmations,
       count(*) FILTER (WHERE m.delivery_status='unknown') AS uncertain,
       count(*) FILTER (WHERE m.metadata->>'wa_delivery'='deferred') AS deferred
FROM public.wa_checkout_attempts a LEFT JOIN public.messages m ON m.metadata->>'wa_attempt'=a.id::text
GROUP BY a.id ORDER BY a.created_at;
SELECT left(a.id::text,8) AS tag,m.metadata->>'wa_notice' AS notice,m.delivery_status,
       m.metadata ? 'wa_claimed' AS claimed, m.provider_message_sid IS NOT NULL AS has_sid,
       coalesce(m.direction='outbound' AND m.provider='twilio' AND m.session_id=a.session_id
         AND m.body=m.assistant_response AND length(m.body)>0,false) AS canonical,
       coalesce(CASE WHEN m.metadata->>'wa_notice'='link' THEN
         m.idempotency_key='wa90:link:'||a.id||':'||m.in_reply_to_id AND i.session_id=a.session_id
           AND i.direction='inbound' AND i.metadata->>'wa_checkout_reserved'='true'
         ELSE m.idempotency_key='wa90:confirmation:'||a.id AND a.phase='paid' END,false) AS bound,
       m.timestamp
FROM public.messages m JOIN public.wa_checkout_attempts a ON m.metadata->>'wa_attempt'=a.id::text
LEFT JOIN public.messages i ON i.id=m.in_reply_to_id
WHERE m.metadata ? 'wa_notice' ORDER BY m.timestamp;
SELECT 'unexpected_notice' AS violation FROM public.messages m
LEFT JOIN public.wa_checkout_attempts a ON m.metadata->>'wa_attempt'=a.id::text
WHERE m.idempotency_key LIKE 'wa90:%' AND (a.id IS NULL OR coalesce(m.metadata->>'wa_notice','') NOT IN ('link','confirmation'));
SELECT 'duplicate_request_or_confirmation' AS violation
FROM public.messages WHERE metadata ? 'wa_attempt' AND metadata ? 'wa_notice'
GROUP BY metadata->>'wa_attempt',metadata->>'wa_notice',
         CASE WHEN metadata->>'wa_notice'='link' THEN in_reply_to_id END
HAVING count(*)>1;
SELECT 'unsafe_attempt' AS violation FROM public.wa_checkout_attempts
WHERE live OR (checkout_id IS NOT NULL AND checkout_id !~ '^cs_test_[a-zA-Z0-9]+$');
SELECT 'notice_count' AS violation FROM public.wa_checkout_attempts a
WHERE (SELECT count(*) FROM public.messages m
       WHERE m.metadata->>'wa_attempt'=a.id::text AND m.metadata->>'wa_notice'='confirmation')
      <> CASE WHEN a.phase='paid' AND a.confirmation_state<>'due' THEN 1 ELSE 0 END;
-- A failed submitted voucher retains its original identity and zero access.
SELECT left(a.id::text,8) AS tag,a.oxxo_closed_at,a.phase,a.review_reason,
       a.phase='expired' AND a.method='oxxo' AND a.intent_id IS NOT NULL
       AND a.failure_session_event IS NOT NULL AND a.failure_intent_event IS NOT NULL
       AND a.failure_session_event<>a.failure_intent_event AND a.link_request IS NULL
       AND a.activated_at IS NULL AND a.confirmation_state IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.commercial_entitlements g
                       WHERE g.source_reference='wa90:'||a.id) AS closed_ok,
       (SELECT count(*) FROM public.wa_checkout_attempts b WHERE b.session_id=a.session_id
          AND b.created_at>a.oxxo_closed_at) AS subsequent_orders
FROM public.wa_checkout_attempts a WHERE a.oxxo_closed_at IS NOT NULL;
COMMIT;

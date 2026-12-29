BEGIN;

-- A verified sandbox delivery can only advance an existing poll. Keep both
-- gates in the mutation, including the late evidence path for closed vouchers.
CREATE OR REPLACE FUNCTION public.wake_wa_checkout(stripe_id text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  UPDATE public.wa_checkout_attempts SET due_at=now()
    WHERE public.commercial_episode_feature_enabled() IS TRUE
      AND current_setting('app.wa_test_payments',true) IS NOT DISTINCT FROM 'on'
      AND live IS FALSE AND stripe_id ~ '^cs_test_[A-Za-z0-9]{1,192}$'
      AND checkout_id=stripe_id AND lease IS NULL AND (
        (phase='waiting' AND due_at>now()) OR
        (phase='expired' AND oxxo_closed_at IS NOT NULL AND review_reason IS NULL AND due_at IS NULL));
$$;

COMMIT;

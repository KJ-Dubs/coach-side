ALTER TABLE public.billing_webhook_events
  ADD COLUMN IF NOT EXISTS square_object_id text,
  ADD COLUMN IF NOT EXISTS square_subscription_id text,
  ADD COLUMN IF NOT EXISTS square_order_id text,
  ADD COLUMN IF NOT EXISTS square_customer_id text,
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_attempt_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS processed_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS diagnostic jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS billing_webhook_events_square_retry_idx
  ON public.billing_webhook_events (provider, processed, received_at)
  WHERE provider = 'square' AND processed = false;

COMMENT ON COLUMN public.billing_webhook_events.diagnostic IS 'Safe processing metadata only: Square status, plan variation and invoice state; never card or customer PII.';
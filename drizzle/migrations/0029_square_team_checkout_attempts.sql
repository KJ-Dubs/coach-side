CREATE TABLE public.square_checkout_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  billing_owner uuid NOT NULL,
  modules text[] NOT NULL DEFAULT '{}'::text[],
  plan_variation_id text NOT NULL,
  square_customer_id text,
  square_checkout_link_id text,
  square_checkout_order_id text,
  square_checkout_url text,
  square_subscription_id text,
  status text NOT NULL DEFAULT 'creating' CHECK (status IN ('creating', 'open', 'review', 'completed', 'abandoned')),
  last_error text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT ALL ON public.square_checkout_attempts TO service_role;

ALTER TABLE public.square_checkout_attempts ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX square_checkout_attempts_one_open_per_team
  ON public.square_checkout_attempts (team_id)
  WHERE status IN ('creating', 'open', 'review');

CREATE UNIQUE INDEX square_checkout_attempts_link_unique
  ON public.square_checkout_attempts (square_checkout_link_id)
  WHERE square_checkout_link_id IS NOT NULL;

CREATE UNIQUE INDEX square_checkout_attempts_order_unique
  ON public.square_checkout_attempts (square_checkout_order_id)
  WHERE square_checkout_order_id IS NOT NULL;

CREATE UNIQUE INDEX square_checkout_attempts_subscription_unique
  ON public.square_checkout_attempts (square_subscription_id)
  WHERE square_subscription_id IS NOT NULL;

CREATE INDEX square_checkout_attempts_team_created_idx
  ON public.square_checkout_attempts (team_id, created_at DESC);

COMMENT ON TABLE public.square_checkout_attempts IS 'Server-only Square checkout provenance. Attempts are retained so late webhooks resolve to the original team without customer/email guessing.';
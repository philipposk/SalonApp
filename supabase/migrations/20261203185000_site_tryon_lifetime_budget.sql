-- Apply after site_tryon and site_tryon_paid_quota. Starts disarmed: this
-- migration records no charge and cannot change the legacy deployed route.
BEGIN;

CREATE TABLE salon.site_tryon_lifetime_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  opening_cents integer CHECK (opening_cents BETWEEN 0 AND 5000),
  opening_day_utc date CHECK (isfinite(opening_day_utc)),
  opening_day_cents integer CHECK (opening_day_cents BETWEEN 0 AND opening_cents),
  opening_day_attempts integer CHECK (opening_day_attempts BETWEEN 0 AND 60),
  daily_attempt_limit integer NOT NULL DEFAULT 60 CHECK (daily_attempt_limit BETWEEN 0 AND 60),
  anonymous_limit integer NOT NULL DEFAULT 3 CHECK (anonymous_limit BETWEEN 0 AND 3),
  verified_extra_limit integer NOT NULL DEFAULT 3 CHECK (verified_extra_limit BETWEEN 0 AND 3),
  daily_budget_cents integer NOT NULL DEFAULT 600 CHECK (daily_budget_cents BETWEEN 0 AND 600),
  lifetime_budget_cents integer NOT NULL DEFAULT 5000 CHECK (lifetime_budget_cents BETWEEN 0 AND 5000),
  unit_max_usd_micros integer CHECK (unit_max_usd_micros BETWEEN 1 AND 50000000),
  eur_per_usd_max_ppm integer CHECK (eur_per_usd_max_ppm BETWEEN 1 AND 5000000),
  all_in_markup_max_ppm integer CHECK (all_in_markup_max_ppm BETWEEN 1000000 AND 5000000),
  profile text CHECK (profile = 'openai:gpt-image-2.6-sunburst:edit:medium:low:1024x1024:n1:jpeg768:v1'),
  pricing_expires_at timestamptz CHECK (isfinite(pricing_expires_at)),
  CHECK (NOT enabled OR (opening_cents IS NOT NULL AND opening_day_utc IS NOT NULL AND opening_day_cents IS NOT NULL AND opening_day_attempts IS NOT NULL
      AND unit_max_usd_micros IS NOT NULL
      AND eur_per_usd_max_ppm IS NOT NULL AND all_in_markup_max_ppm IS NOT NULL
      AND profile IS NOT NULL AND pricing_expires_at IS NOT NULL))
);
INSERT INTO salon.site_tryon_lifetime_policy DEFAULT VALUES;

-- Append-only reservation evidence. No photos, hashes of photos, customer
-- identifiers, result previews or billing credentials are stored here.
CREATE TABLE salon.site_tryon_lifetime_reservations (
  request_id uuid PRIMARY KEY,
  cost_cents integer NOT NULL CHECK (cost_cents BETWEEN 1 AND 5000),
  day_utc date NOT NULL,
  eur_per_usd_max_ppm integer NOT NULL,
  all_in_markup_max_ppm integer NOT NULL,
  reserved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX site_tryon_lifetime_reservation_day ON salon.site_tryon_lifetime_reservations(day_utc);

-- Complete successful API usage observations, not billed amounts. A missing
-- usage payload or an ambiguous provider outcome leaves the hold untouched.
CREATE TABLE salon.site_tryon_lifetime_usage (
  request_id uuid PRIMARY KEY REFERENCES salon.site_tryon_lifetime_reservations(request_id),
  image_input_tokens integer NOT NULL,
  text_input_tokens integer NOT NULL,
  output_tokens integer NOT NULL,
  estimated_eur_cents integer NOT NULL CHECK (estimated_eur_cents >= 1),
  exceeded_hold boolean NOT NULL
);

CREATE TABLE salon.site_tryon_lifetime_alert (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  reached_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reserved_cents integer NOT NULL CHECK (reserved_cents BETWEEN 2000 AND 5000)
);

-- Only server-derived pseudonyms, scoped to a UTC day; no email addresses or
-- Auth metadata. UNIQUE enforces exactly one browser per account and one
-- account per browser on that day, even across sessions and concurrent tabs.
CREATE TABLE salon.site_tryon_lifetime_browser_days (
  day_utc date NOT NULL,
  browser_bucket text NOT NULL CHECK (browser_bucket ~ '^[0-9a-f]{64}$'),
  anonymous_attempts integer NOT NULL DEFAULT 0 CHECK (anonymous_attempts BETWEEN 0 AND 3),
  verified_attempts integer NOT NULL DEFAULT 0 CHECK (verified_attempts BETWEEN 0 AND 3),
  PRIMARY KEY(day_utc,browser_bucket)
);
CREATE TABLE salon.site_tryon_lifetime_account_days (
  day_utc date NOT NULL,
  account_bucket text NOT NULL CHECK (account_bucket ~ '^[0-9a-f]{64}$'),
  browser_bucket text NOT NULL,
  extra_attempts integer NOT NULL DEFAULT 0 CHECK (extra_attempts BETWEEN 0 AND 3),
  PRIMARY KEY(day_utc,account_bucket),
  UNIQUE(day_utc,browser_bucket),
  FOREIGN KEY(day_utc,browser_bucket) REFERENCES salon.site_tryon_lifetime_browser_days(day_utc,browser_bucket) ON DELETE CASCADE
);
CREATE TABLE salon.site_tryon_lifetime_six_alerts (
  day_utc date NOT NULL,
  account_bucket text NOT NULL,
  event_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  PRIMARY KEY(day_utc,account_bucket),
  FOREIGN KEY(day_utc,account_bucket) REFERENCES salon.site_tryon_lifetime_account_days(day_utc,account_bucket) ON DELETE CASCADE
);

ALTER TABLE salon.site_tryon_lifetime_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE salon.site_tryon_lifetime_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE salon.site_tryon_lifetime_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE salon.site_tryon_lifetime_alert ENABLE ROW LEVEL SECURITY;
ALTER TABLE salon.site_tryon_lifetime_browser_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE salon.site_tryon_lifetime_account_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE salon.site_tryon_lifetime_six_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON salon.site_tryon_lifetime_policy, salon.site_tryon_lifetime_reservations,
  salon.site_tryon_lifetime_usage, salon.site_tryon_lifetime_alert, salon.site_tryon_lifetime_browser_days,
  salon.site_tryon_lifetime_account_days, salon.site_tryon_lifetime_six_alerts FROM PUBLIC, anon, authenticated, service_role;

-- Opening usage is a manual conservative reconciliation of earlier usage.
-- Never decrease it or quietly reset history by changing the pricing policy.
CREATE FUNCTION salon.site_tryon_lifetime_policy_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, salon AS $$
DECLARE v_reserved integer;
BEGIN
  IF OLD.opening_cents IS NOT NULL AND (NEW.opening_cents IS NULL OR NEW.opening_cents < OLD.opening_cents) THEN
    RAISE EXCEPTION 'Cannot decrease lifetime opening reservations';
  END IF;
  IF (OLD.opening_day_utc IS NOT NULL AND NEW.opening_day_utc IS DISTINCT FROM OLD.opening_day_utc)
    OR (OLD.opening_day_cents IS NOT NULL AND (NEW.opening_day_cents IS NULL OR NEW.opening_day_cents < OLD.opening_day_cents))
    OR (OLD.opening_day_attempts IS NOT NULL AND (NEW.opening_day_attempts IS NULL OR NEW.opening_day_attempts < OLD.opening_day_attempts))
    OR NEW.opening_day_utc > (clock_timestamp() AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'Cannot move or decrease daily opening reservations';
  END IF;
  IF NEW.opening_cents IS NOT NULL THEN
    SELECT NEW.opening_cents + coalesce(sum(cost_cents), 0)::integer INTO v_reserved
      FROM salon.site_tryon_lifetime_reservations;
    IF v_reserved > 5000 THEN RAISE EXCEPTION 'Opening reservations would exceed lifetime cap'; END IF;
    IF v_reserved >= 2000 THEN
      INSERT INTO salon.site_tryon_lifetime_alert(reserved_cents) VALUES (v_reserved) ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION salon.site_tryon_lifetime_policy_update() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER site_tryon_lifetime_policy_update BEFORE UPDATE ON salon.site_tryon_lifetime_policy
  FOR EACH ROW EXECUTE FUNCTION salon.site_tryon_lifetime_policy_update();

-- Only the website server has the secret. It resolves Auth via getUser and
-- verifies the signed browser cookie before requesting a debit. NULL ID is a
-- read-only probe; the single policy row serializes all budget and identity debits.
CREATE FUNCTION salon.site_tryon_lifetime_gate(
  p_secret text, p_profile text, p_request_id uuid, p_browser_bucket text, p_account_bucket text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, salon AS $$
DECLARE
  cfg salon.site_tryon_lifetime_policy%ROWTYPE;
  v_cost integer;
  v_reserved integer;
  v_daily_reserved integer;
  v_attempts_today integer;
  v_anonymous integer := 0;
  v_browser_extra integer := 0;
  v_account_extra integer := 0;
  v_bound_browser text;
  v_bound_account text;
  v_now timestamptz;
  v_day_utc date;
  v_reset_at timestamptz;
  v_reason text;
  v_left integer;
  v_admin boolean := false;
  consume constant boolean := p_request_id IS NOT NULL;
  v_meta jsonb := '{}'::jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM salon.site_tryon_config
    WHERE secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex'))
    OR p_browser_bucket IS NULL OR p_browser_bucket !~ '^[0-9a-f]{64}$'
    OR (p_account_bucket IS NOT NULL AND p_account_bucket !~ '^[0-9a-f]{64}$') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unavailable', 'left', 0);
  END IF;
  SELECT * INTO cfg FROM salon.site_tryon_lifetime_policy WHERE singleton FOR UPDATE;
  v_now := clock_timestamp();
  v_day_utc := (v_now AT TIME ZONE 'UTC')::date;
  v_reset_at := (v_day_utc + 1)::timestamp AT TIME ZONE 'UTC';
  v_meta := jsonb_build_object('reset_at',v_reset_at);
  -- The server passes the user JWT on a separate authenticated DB client only
  -- after getUser and verified email. Do not accept a caller-supplied admin bit.
  v_admin := p_account_bucket IS NOT NULL AND salon.site_is_admin() IS TRUE;
  IF v_admin THEN
    v_meta := v_meta || jsonb_build_object('admin_mode',true);
    IF NOT consume THEN v_meta := v_meta || jsonb_build_object('estimated_attempt_cents',NULL); END IF;
  END IF;
  IF NOT consume THEN
    -- These fields are for the production runtime's private log only, never HTTP JSON.
    v_meta := v_meta || jsonb_build_object(
      'alert_threshold_crossed', EXISTS (SELECT 1 FROM salon.site_tryon_lifetime_alert WHERE singleton),
      'quota_six_events', coalesce((SELECT jsonb_agg(event_id ORDER BY day_utc,event_id)
        FROM salon.site_tryon_lifetime_six_alerts WHERE day_utc BETWEEN v_day_utc-1 AND v_day_utc),'[]'::jsonb));
  END IF;
  IF cfg.singleton IS NOT TRUE OR NOT cfg.enabled OR cfg.profile IS DISTINCT FROM p_profile
    OR cfg.pricing_expires_at <= v_now THEN
    RETURN v_meta || jsonb_build_object('ok',false,'reason','unavailable','left',0);
  END IF;
  IF consume AND EXISTS (SELECT 1 FROM salon.site_tryon_lifetime_reservations WHERE request_id = p_request_id) THEN
    RETURN v_meta || jsonb_build_object('ok',false,'reason','duplicate','left',0);
  END IF;
  -- micros USD × ppm EUR/USD × ppm all-in uplift → EUR cents, rounded up.
  v_cost := ceil(cfg.unit_max_usd_micros::numeric * cfg.eur_per_usd_max_ppm * cfg.all_in_markup_max_ppm / 10000000000000000)::integer;
  IF NOT consume AND v_admin AND v_cost > 0 THEN
    v_meta := v_meta || jsonb_build_object('estimated_attempt_cents',v_cost);
  END IF;
  SELECT cfg.opening_cents + coalesce(sum(cost_cents),0)::integer,
    CASE WHEN cfg.opening_day_utc = v_day_utc THEN cfg.opening_day_cents ELSE 0 END
      + coalesce(sum(cost_cents) FILTER (WHERE day_utc=v_day_utc),0)::integer,
    CASE WHEN cfg.opening_day_utc = v_day_utc THEN cfg.opening_day_attempts ELSE 0 END
      + (count(*) FILTER (WHERE day_utc=v_day_utc))::integer
    INTO v_reserved,v_daily_reserved,v_attempts_today FROM salon.site_tryon_lifetime_reservations;
  IF v_cost IS NULL OR v_cost < 1 OR v_reserved + v_cost > cfg.lifetime_budget_cents THEN
    RETURN v_meta || jsonb_build_object('ok',false,'reason','lifetime_cap','left',0);
  END IF;
  IF v_daily_reserved + v_cost > cfg.daily_budget_cents THEN
    RETURN v_meta || jsonb_build_object('ok',false,'reason','daily_budget','left',0);
  END IF;
  IF v_attempts_today >= cfg.daily_attempt_limit THEN
    RETURN v_meta || jsonb_build_object('ok',false,'reason','daily_attempts','left',0);
  END IF;

  IF v_admin THEN
    -- This bypass is only personal; the shared count and money holds are common.
    v_left := cfg.daily_attempt_limit-v_attempts_today;
  ELSE
    SELECT anonymous_attempts,verified_attempts INTO v_anonymous,v_browser_extra
      FROM salon.site_tryon_lifetime_browser_days WHERE day_utc=v_day_utc AND browser_bucket=p_browser_bucket;
    v_anonymous := coalesce(v_anonymous,0);
    v_browser_extra := coalesce(v_browser_extra,0);
    IF p_account_bucket IS NOT NULL THEN
      SELECT account_bucket INTO v_bound_account FROM salon.site_tryon_lifetime_account_days
        WHERE day_utc=v_day_utc AND browser_bucket=p_browser_bucket;
      SELECT browser_bucket,extra_attempts INTO v_bound_browser,v_account_extra FROM salon.site_tryon_lifetime_account_days
        WHERE day_utc=v_day_utc AND account_bucket=p_account_bucket;
      v_account_extra := coalesce(v_account_extra,0);
      -- Apply binding even while spending a browser credit once the account is known.
      IF (v_bound_account IS NOT NULL AND v_bound_account<>p_account_bucket)
        OR (v_bound_browser IS NOT NULL AND v_bound_browser<>p_browser_bucket) THEN
        RETURN v_meta || jsonb_build_object('ok',false,'reason','daily_user_cap','left',0);
      END IF;
    END IF;
    v_left := greatest(cfg.anonymous_limit-v_anonymous,0) + CASE WHEN p_account_bucket IS NULL THEN 0
      ELSE greatest(least(cfg.verified_extra_limit-v_browser_extra,cfg.verified_extra_limit-v_account_extra),0) END;
    IF v_left=0 THEN
      v_reason := CASE WHEN p_account_bucket IS NULL AND cfg.verified_extra_limit>v_browser_extra THEN 'email_needed' ELSE 'daily_user_cap' END;
      RETURN v_meta || jsonb_build_object('ok',false,'reason',v_reason,'left',0);
    END IF;
  END IF;

  IF consume THEN
    IF NOT v_admin THEN
      INSERT INTO salon.site_tryon_lifetime_browser_days(day_utc,browser_bucket) VALUES(v_day_utc,p_browser_bucket) ON CONFLICT DO NOTHING;
      IF p_account_bucket IS NOT NULL AND v_bound_browser IS NULL THEN
        INSERT INTO salon.site_tryon_lifetime_account_days(day_utc,account_bucket,browser_bucket)
          VALUES(v_day_utc,p_account_bucket,p_browser_bucket);
      END IF;
      IF v_anonymous < cfg.anonymous_limit THEN
        UPDATE salon.site_tryon_lifetime_browser_days SET anonymous_attempts=anonymous_attempts+1
          WHERE day_utc=v_day_utc AND browser_bucket=p_browser_bucket RETURNING anonymous_attempts INTO v_anonymous;
      ELSE
        UPDATE salon.site_tryon_lifetime_browser_days SET verified_attempts=verified_attempts+1
          WHERE day_utc=v_day_utc AND browser_bucket=p_browser_bucket RETURNING verified_attempts INTO v_browser_extra;
        UPDATE salon.site_tryon_lifetime_account_days SET extra_attempts=extra_attempts+1
          WHERE day_utc=v_day_utc AND account_bucket=p_account_bucket RETURNING extra_attempts INTO v_account_extra;
        IF v_anonymous=3 AND v_browser_extra=3 AND v_account_extra=3 THEN
          INSERT INTO salon.site_tryon_lifetime_six_alerts(day_utc,account_bucket) VALUES(v_day_utc,p_account_bucket) ON CONFLICT DO NOTHING;
        END IF;
      END IF;
    END IF;
    INSERT INTO salon.site_tryon_lifetime_reservations(request_id,cost_cents,day_utc,eur_per_usd_max_ppm,all_in_markup_max_ppm,reserved_at)
      VALUES(p_request_id,v_cost,v_day_utc,cfg.eur_per_usd_max_ppm,cfg.all_in_markup_max_ppm,v_now);
    v_reserved := v_reserved+v_cost;
    v_daily_reserved := v_daily_reserved+v_cost;
    v_attempts_today := v_attempts_today+1;
    v_left := v_left-1;
    IF v_reserved>=2000 THEN INSERT INTO salon.site_tryon_lifetime_alert(reserved_cents) VALUES(v_reserved) ON CONFLICT DO NOTHING; END IF;
    DELETE FROM salon.site_tryon_lifetime_browser_days WHERE day_utc<v_day_utc-7;
  END IF;
  v_left := least(v_left,(cfg.lifetime_budget_cents-v_reserved)/v_cost,(cfg.daily_budget_cents-v_daily_reserved)/v_cost,cfg.daily_attempt_limit-v_attempts_today);
  IF v_left=0 THEN
    v_reason := CASE WHEN v_reserved+v_cost>cfg.lifetime_budget_cents THEN 'lifetime_cap'
      WHEN v_daily_reserved+v_cost>cfg.daily_budget_cents THEN 'daily_budget'
      WHEN v_attempts_today>=cfg.daily_attempt_limit THEN 'daily_attempts'
      WHEN NOT v_admin AND p_account_bucket IS NULL AND cfg.verified_extra_limit>v_browser_extra THEN 'email_needed' ELSE 'daily_user_cap' END;
  END IF;
  RETURN v_meta || jsonb_build_object('ok',true,'left',v_left) ||
    CASE WHEN v_reason IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reason',v_reason) END;
END $$;
REVOKE ALL ON FUNCTION salon.site_tryon_lifetime_gate(text,text,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION salon.site_tryon_lifetime_gate(text,text,uuid,text,text) TO anon,authenticated,service_role;

CREATE FUNCTION salon.site_tryon_lifetime_observe(
  p_secret text, p_request_id uuid, p_image_input integer, p_text_input integer, p_output integer
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, salon AS $$
DECLARE hold salon.site_tryon_lifetime_reservations%ROWTYPE; v_estimate integer;
BEGIN
  IF p_image_input IS NULL OR NOT p_image_input BETWEEN 1 AND 1000000
    OR p_text_input IS NULL OR NOT p_text_input BETWEEN 1 AND 1000000
    OR p_output IS NULL OR NOT p_output BETWEEN 1 AND 1000000
    OR NOT EXISTS (SELECT 1 FROM salon.site_tryon_config WHERE
      secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')) THEN
    RETURN false;
  END IF;
  PERFORM 1 FROM salon.site_tryon_lifetime_policy WHERE singleton FOR UPDATE;
  SELECT * INTO hold FROM salon.site_tryon_lifetime_reservations WHERE request_id = p_request_id;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Current Sunburst public USD rates (micros per token); undiscounted.
  -- Use the hold's original FX/uplift. No refunds or invoice claims.
  v_estimate := ceil((p_image_input * 8 + p_text_input * 5 + p_output * 30)::numeric
    * hold.eur_per_usd_max_ppm * hold.all_in_markup_max_ppm / 10000000000000000)::integer;
  INSERT INTO salon.site_tryon_lifetime_usage VALUES
    (p_request_id, p_image_input, p_text_input, p_output, v_estimate, v_estimate > hold.cost_cents)
  ON CONFLICT DO NOTHING;
  IF v_estimate > hold.cost_cents THEN
    UPDATE salon.site_tryon_lifetime_policy SET enabled = false WHERE singleton;
    RETURN false;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION salon.site_tryon_lifetime_observe(text, uuid, integer, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION salon.site_tryon_lifetime_observe(text, uuid, integer, integer, integer)
  TO anon, authenticated, service_role;

-- Aggregate only, for the existing email-authenticated salon administration UI.
CREATE FUNCTION salon.site_tryon_lifetime_admin_status() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, salon AS $$
DECLARE cfg salon.site_tryon_lifetime_policy%ROWTYPE; v_reserved integer; v_reached timestamptz;
  v_attempts integer; v_metered_attempts integer; v_metered integer; v_outliers integer;
  v_daily_reserved integer; v_attempts_today integer; v_day_utc date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
  v_anonymous_today integer; v_verified_today integer; v_six_today integer;
BEGIN
  IF salon.site_is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  SELECT * INTO cfg FROM salon.site_tryon_lifetime_policy WHERE singleton;
  IF NOT FOUND THEN RAISE EXCEPTION 'No lifetime policy' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(cfg.opening_cents, 0) + coalesce(sum(cost_cents), 0)::integer, count(*)::integer,
    CASE WHEN cfg.opening_day_utc = v_day_utc THEN coalesce(cfg.opening_day_cents, 0) ELSE 0 END
      + coalesce(sum(cost_cents) FILTER (WHERE day_utc = v_day_utc), 0)::integer,
    CASE WHEN cfg.opening_day_utc = v_day_utc THEN coalesce(cfg.opening_day_attempts, 0) ELSE 0 END
      + (count(*) FILTER (WHERE day_utc = v_day_utc))::integer
    INTO v_reserved, v_attempts, v_daily_reserved, v_attempts_today FROM salon.site_tryon_lifetime_reservations;
  SELECT reached_at INTO v_reached FROM salon.site_tryon_lifetime_alert WHERE singleton;
  SELECT coalesce(sum(estimated_eur_cents), 0)::integer, count(*)::integer,
    count(*) FILTER (WHERE exceeded_hold)::integer INTO v_metered, v_metered_attempts, v_outliers FROM salon.site_tryon_lifetime_usage;
  SELECT coalesce(sum(anonymous_attempts),0)::integer,coalesce(sum(verified_attempts),0)::integer INTO v_anonymous_today,v_verified_today
    FROM salon.site_tryon_lifetime_browser_days WHERE day_utc=v_day_utc;
  SELECT count(*)::integer INTO v_six_today FROM salon.site_tryon_lifetime_six_alerts WHERE day_utc=v_day_utc;
  RETURN jsonb_build_object('armed', cfg.enabled AND cfg.pricing_expires_at > statement_timestamp(),
    'opening_cents', coalesce(cfg.opening_cents, 0), 'reserved_cents', v_reserved, 'remaining_cents', greatest(cfg.lifetime_budget_cents - v_reserved,0),
    'budget_cents', cfg.lifetime_budget_cents, 'alert_cents', 2000, 'threshold_reached_at', v_reached,
    'pricing_expires_at', cfg.pricing_expires_at, 'metering', 'reserved_upper_bound',
    'daily_budget_cents', cfg.daily_budget_cents, 'daily_reserved_cents', v_daily_reserved,
    'daily_remaining_cents', greatest(cfg.daily_budget_cents - v_daily_reserved,0), 'day_utc', v_day_utc,
    'reset_at', (v_day_utc+1)::timestamp AT TIME ZONE 'UTC',
    'daily_attempt_limit', cfg.daily_attempt_limit, 'daily_attempts', v_attempts_today,
    'daily_attempts_remaining', greatest(cfg.daily_attempt_limit - v_attempts_today,0),
    'anonymous_limit', cfg.anonymous_limit, 'verified_extra_limit', cfg.verified_extra_limit,
    'daily_anonymous_attempts', v_anonymous_today, 'daily_verified_attempts', v_verified_today,
    'quota_six_events_today', v_six_today,
    'metered_estimate_cents', v_metered, 'metered_attempts', v_metered_attempts, 'unmetered_attempts', v_attempts - v_metered_attempts,
    'outlier_count', v_outliers);
END $$;
REVOKE ALL ON FUNCTION salon.site_tryon_lifetime_admin_status() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION salon.site_tryon_lifetime_admin_status() TO authenticated;

-- Admins can lower or restore within the original owner-approved limits. This
-- routine cannot arm paid use, alter pricing, reset counters, or edit history.
CREATE FUNCTION salon.site_tryon_lifetime_admin_settings(
  p_daily_attempt_limit integer, p_anonymous_limit integer, p_verified_extra_limit integer,
  p_daily_budget_cents integer, p_lifetime_budget_cents integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, salon AS $$
BEGIN
  IF salon.site_is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  IF p_daily_attempt_limit IS NULL OR NOT p_daily_attempt_limit BETWEEN 0 AND 60
    OR p_anonymous_limit IS NULL OR NOT p_anonymous_limit BETWEEN 0 AND 3
    OR p_verified_extra_limit IS NULL OR NOT p_verified_extra_limit BETWEEN 0 AND 3
    OR p_daily_budget_cents IS NULL OR NOT p_daily_budget_cents BETWEEN 0 AND 600
    OR p_lifetime_budget_cents IS NULL OR NOT p_lifetime_budget_cents BETWEEN 0 AND 5000 THEN
      RAISE EXCEPTION 'Outside approved budget limits' USING ERRCODE='22023';
  END IF;
  UPDATE salon.site_tryon_lifetime_policy SET daily_attempt_limit=p_daily_attempt_limit,
    anonymous_limit=p_anonymous_limit,verified_extra_limit=p_verified_extra_limit,
    daily_budget_cents=p_daily_budget_cents,lifetime_budget_cents=p_lifetime_budget_cents
    WHERE singleton;
  RETURN salon.site_tryon_lifetime_admin_status();
END $$;
REVOKE ALL ON FUNCTION salon.site_tryon_lifetime_admin_settings(integer,integer,integer,integer,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION salon.site_tryon_lifetime_admin_settings(integer,integer,integer,integer,integer) TO authenticated;

COMMIT;

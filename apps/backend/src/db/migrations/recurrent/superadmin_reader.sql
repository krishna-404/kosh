-- The role the superadmin MCP's SQL tool runs as (modules/superadmin-mcp): it can read
-- every table, and none of the secrets in them. Re-applied on every `db up`,
-- so the grants always match this list and every table that exists.
--
-- A new column holding a password, token, key or sealed value goes in
-- `hidden` below; `superadmin_mcp.test.ts` fails until it does.
--
-- Creating a role needs CREATEROLE. Where the app's database user lacks it,
-- this says so and does nothing; the MCP's other tools still work.
DO $$
DECLARE
	hidden CONSTANT text[] := ARRAY[
		'accounts.password',
		'accounts.access_token',
		'accounts.refresh_token',
		'accounts.id_token',
		'sessions.token',
		'verifications.value',
		'access_grants.invite_token',
		'broker_connections.api_key_sealed',
		'broker_connections.api_secret_sealed',
		'broker_connections.access_token_sealed',
		'broker_connections.consent_id',
		'devices.device_key',
		'devices.fcm_token',
		'push_devices.fcm_token',
		'teams_api.api_secret_hash',
		'teams_api.subscription_alert_webhook_bearer_token'
	];
	tbl record;
	visible text;
	everything text;
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kosh_superadmin_reader') THEN
		IF NOT EXISTS (
			SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolcreaterole)
		) THEN
			RAISE NOTICE 'kosh_superadmin_reader not created: % cannot create roles. The supersuperadmin MCP''s SQL tool stays off.', current_user;
			RETURN;
		END IF;
		CREATE ROLE kosh_superadmin_reader NOLOGIN NOINHERIT;
	END IF;
	IF NOT pg_has_role(current_user, 'kosh_superadmin_reader', 'MEMBER') THEN
		EXECUTE format('GRANT kosh_superadmin_reader TO %I', current_user);
	END IF;
	GRANT USAGE ON SCHEMA public TO kosh_superadmin_reader;

	FOR tbl IN
		SELECT c.relname AS name
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p')
	LOOP
		SELECT
			string_agg(quote_ident(column_name), ', ') FILTER (
				WHERE NOT (tbl.name || '.' || column_name) = ANY (hidden)
			),
			string_agg(quote_ident(column_name), ', ')
		INTO visible, everything
		FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = tbl.name;

		-- Start clean: table-wide and per-column grants both.
		EXECUTE format('REVOKE ALL ON public.%I FROM kosh_superadmin_reader', tbl.name);
		IF everything IS NOT NULL THEN
			EXECUTE format('REVOKE SELECT (%s) ON public.%I FROM kosh_superadmin_reader', everything, tbl.name);
		END IF;

		IF visible IS NULL THEN
			CONTINUE;
		ELSIF visible = everything THEN
			EXECUTE format('GRANT SELECT ON public.%I TO kosh_superadmin_reader', tbl.name);
		ELSE
			EXECUTE format('GRANT SELECT (%s) ON public.%I TO kosh_superadmin_reader', visible, tbl.name);
		END IF;
	END LOOP;
END
$$;

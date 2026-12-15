-- Run in the Nufri project only, after the function and its secrets are ready.
-- Enable Supabase Cron (pg_cron), pg_net, and Vault first. Create the Vault
-- secrets nufri_budget_url (function URL) and nufri_budget_cron (same value
-- as NUFRI_BUDGET_CRON). Never paste actual secrets into this file.
do $$
begin
  if not exists(select 1 from vault.decrypted_secrets
    where name='nufri_budget_url'
      and decrypted_secret='https://loiyohgcgcgdjrkrbpgm.supabase.co/functions/v1/budget-reminders')
    or not exists(select 1 from vault.decrypted_secrets
      where name='nufri_budget_cron' and length(decrypted_secret)>=32) then
    raise exception 'Configure los secretos de Nufri en Vault antes de programar.';
  end if;
end $$;
select cron.schedule(
  'nufri-budget-reminders-v1',
  '0 13 * * *', -- 08:00 in Bogotá (UTC−05)
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name='nufri_budget_url' limit 1),
      headers := jsonb_build_object('Content-Type','application/json','x-nufri-cron',
        (select decrypted_secret from vault.decrypted_secrets where name='nufri_budget_cron' limit 1)),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  $job$
);

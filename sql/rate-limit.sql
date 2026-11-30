-- À appliquer avant le déploiement du code qui utilise cette fonction.
-- Compteurs partagés entre les instances Vercel ; seuls les serveurs utilisant service_role y accèdent.
begin;
create table if not exists public.site_rate_limit (
  cle text not null,
  fenetre bigint not null,
  nombre integer not null,
  expire timestamptz not null,
  primary key (cle, fenetre)
);
alter table public.site_rate_limit enable row level security;
revoke all on table public.site_rate_limit from public, anon, authenticated;

create or replace function public.site_rate_limit_consumer(p_cle text, p_secondes integer, p_max integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_fenetre bigint;
  v_nombre integer;
begin
  if p_cle !~ '^[a-z0-9_-]{1,30}:[a-f0-9]{64}$' or p_secondes not between 60 and 86400 or p_max not between 1 and 10000 then
    raise exception 'Paramètres invalides';
  end if;
  v_fenetre := floor(extract(epoch from now()) / p_secondes)::bigint;
  insert into public.site_rate_limit as compteur(cle, fenetre, nombre, expire)
  values (p_cle, v_fenetre, 1, to_timestamp((v_fenetre + 1) * p_secondes) + interval '1 day')
  on conflict (cle, fenetre) do update set nombre = compteur.nombre + 1
  returning nombre into v_nombre;
  if random() < 0.01 then
    delete from public.site_rate_limit where expire < now();
  end if;
  return v_nombre <= p_max;
end;
$$;
revoke all on function public.site_rate_limit_consumer(text, integer, integer) from public, anon, authenticated;
grant execute on function public.site_rate_limit_consumer(text, integer, integer) to service_role;
commit;

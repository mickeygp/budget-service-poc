-- RSV-2015 was settled two days before it was reserved, so a replay of those days showed a negative
-- reserved amount. Only the sample data changes; it is loaded by the next reset_sample_data().

alter function sample_data() rename to sample_data_0005;
create function sample_data() returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select s || jsonb_build_object('ledger', (
    select jsonb_agg(
      case when v ->> 'ref' = 'RSV-2015' and v ->> 't' in ('CONSUME', 'RELEASE')
        then v || '{"at": "2026-04-28 16:05"}' else v end order by i)
    from jsonb_array_elements(s -> 'ledger') with ordinality t (v, i)))
  from sample_data_0005() s
$$;

revoke all on function sample_data() from public, anon, authenticated, service_role;

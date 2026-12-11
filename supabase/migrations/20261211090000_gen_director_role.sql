-- ახალი როლი: გენ. დირექტორი (gen_director) — მხოლოდ ნახვა.
-- გვერდები (კოდში): ეკონომიკა (სრული ხედი), შედარება, არქივი, VS ფაქტი, პაიპლაინი/ფორმა 505, ლოგი, სანაგვე.
-- სანაგვე: ხედავს ყველა ჩანაწერს; აღდგენა/საბოლოო წაშლა — არა (restore/purge უცვლელია).
ALTER TABLE public.app_users DROP CONSTRAINT IF EXISTS app_users_role_check;
ALTER TABLE public.app_users ADD CONSTRAINT app_users_role_check CHECK (role = ANY (ARRAY[
  'full','commercial','sales','sales_head','gen_director','technical','accounting','procurement','administration','partial']));

CREATE OR REPLACE FUNCTION public.app_trash_list(p_code text)
 RETURNS TABLE(id uuid, table_name text, row_key text, label text, deleted_at timestamp with time zone, deleted_by text, size_bytes integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_role text := public.app_role_of(p_code);
begin
  if v_role is null or v_role not in ('full','sales_head','gen_director') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select d.id, d.table_name, d.row_key,
           coalesce(d.data->>'name', d.data->>'label', d.data->>'project_name',
                    d.data->'data'->>'name', d.data->'data'->>'projectName',
                    d.data->>'field_key', d.data->>'page_key', d.row_key) as label,
           d.deleted_at, d.deleted_by, octet_length(d.data::text)
      from public.deleted_items d
     where v_role in ('full','gen_director') or d.table_name in ('app_backups','pipeline_projects')
     order by d.deleted_at desc;
end $function$;

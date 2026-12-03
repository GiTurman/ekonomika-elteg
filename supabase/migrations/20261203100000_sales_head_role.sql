-- ახალი როლი „გაყიდვები-უფროსი" (sales_head).
-- = „გაყიდვები"-ს უფლებები + ხედავს ყველა გაყიდვების მენეჯერის ნამუშევარს
--   + შეუძლია ეკონომიკების (არქივის) წაშლა, ფორმა 505-ში წაშლა და
--   სანაგვიდან აღდგენა (მხოლოდ ეკონომიკები და ფორმა 505). საბოლოო წაშლა — მხოლოდ ფინანსები.

-- 1) როლის ნებართვა app_users-ში
alter table public.app_users drop constraint if exists app_users_role_check;
alter table public.app_users add constraint app_users_role_check check (role = any (array[
  'full','commercial','sales','sales_head','technical','accounting','procurement','administration','partial'
]::text[]));

-- 2) გვერდების / ველების უფლებები — იგივე, რაც „გაყიდვები"-ს
update public.page_permissions set allowed_roles = allowed_roles || array['sales_head']
 where 'sales' = any(allowed_roles) and not ('sales_head' = any(allowed_roles));
update public.field_permissions set allowed_roles = allowed_roles || array['sales_head']
 where 'sales' = any(allowed_roles) and not ('sales_head' = any(allowed_roles));
update public.field_visibility set allowed_roles = allowed_roles || array['sales_head']
 where 'sales' = any(allowed_roles) and not ('sales_head' = any(allowed_roles));

-- 3) დამხმარე: გამომძახებლის როლი კოდით
create or replace function public.app_role_of(p_code text)
returns text language sql stable security definer set search_path = public as $$
  select role from public.app_users
   where btrim(coalesce(p_code,'')) <> '' and code = btrim(p_code) limit 1;
$$;
revoke all on function public.app_role_of(text) from public, anon, authenticated;

-- 4) ეკონომიკის (არქივის ჩანაწერის) წაშლა → სანაგვე. full + sales_head
create or replace function public.app_backup_delete(p_code text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text; v_role text;
begin
  select name, role into v_name, v_role from public.app_users
   where btrim(coalesce(p_code,'')) <> '' and code = btrim(p_code);
  if v_role is null or v_role not in ('full','sales_head') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_id is null or p_id = '' or p_id = '*' then raise exception 'key required'; end if;
  perform public._trash_rows('app_backups', 'id', p_id, v_name);
  delete from public.app_backups where id::text = p_id;
end $$;
grant execute on function public.app_backup_delete(text, text) to anon, authenticated;

-- 5) ფორმა 505-ის წაშლა: full, commercial + sales_head
create or replace function public.app_pipeline_delete(p_code text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text; v_role text;
begin
  select name, role into v_name, v_role from public.app_users
   where btrim(coalesce(p_code,'')) <> '' and code = btrim(p_code);
  if v_role is null or v_role not in ('full','commercial','sales_head') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_id is null or p_id = '' or p_id = '*' then raise exception 'key required'; end if;
  perform public._trash_rows('pipeline_projects', 'id', p_id, v_name);
  delete from public.pipeline_projects where id::text = p_id;
end $$;

-- 6) სანაგვე: full — ყველაფერი; sales_head — მხოლოდ ეკონომიკები და ფორმა 505
create or replace function public.app_trash_list(p_code text)
returns table(id uuid, table_name text, row_key text, label text, deleted_at timestamptz, deleted_by text, size_bytes integer)
language plpgsql stable security definer set search_path = public as $$
declare v_role text := public.app_role_of(p_code);
begin
  if v_role is null or v_role not in ('full','sales_head') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select d.id, d.table_name, d.row_key,
           coalesce(d.data->>'name', d.data->>'label', d.data->>'project_name',
                    d.data->'data'->>'name', d.data->'data'->>'projectName',
                    d.data->>'field_key', d.data->>'page_key', d.row_key) as label,
           d.deleted_at, d.deleted_by, octet_length(d.data::text)
      from public.deleted_items d
     where v_role = 'full' or d.table_name in ('app_backups','pipeline_projects')
     order by d.deleted_at desc;
end $$;

create or replace function public.app_trash_restore(p_code text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.deleted_items; v_exists boolean; v_role text := public.app_role_of(p_code);
begin
  if v_role is null or v_role not in ('full','sales_head') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into d from public.deleted_items where id = p_id;
  if not found then raise exception 'not found'; end if;
  if v_role <> 'full' and d.table_name not in ('app_backups','pipeline_projects') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  execute format('select exists (select 1 from public.%I t where t.%I::text = $1)', d.table_name, d.key_col)
    into v_exists using d.row_key;
  if v_exists then raise exception 'already exists'; end if;
  execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)',
                 d.table_name, d.table_name) using d.data;
  delete from public.deleted_items where id = p_id;
end $$;
-- app_trash_purge (საბოლოო წაშლა) უცვლელია — მხოლოდ full.

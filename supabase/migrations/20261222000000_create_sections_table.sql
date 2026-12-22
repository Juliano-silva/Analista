create table if not exists public.sections (
    id text primary key,
    name text not null,
    quantity integer not null default 0,
    user_id uuid not null references public.users (id) on delete cascade
);

create unique index if not exists sections_user_name_idx
    on public.sections (user_id, name);

alter table public.sections enable row level security;

grant select, insert, update, delete on public.sections to authenticated;

drop policy if exists "Users can manage own sections" on public.sections;
create policy "Users can manage own sections"
    on public.sections for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

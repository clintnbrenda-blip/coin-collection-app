-- Changer counter readings, read from the "Inside of Changer" photos.
--
-- The change machine has three counters that only count up (dollars put in):
--   lcd_left  - left green LCD   (board 646)
--   lcd_right - right green LCD  (board 766)
--   red       - red 5-digit display (board 207 "Double BD")
-- Each collection photographs them; the reading from one collection minus the
-- previous collection's reading = dollars collected, per counter.
--
-- OWNER-ONLY: employees have no access to this table. Employee-side code
-- records readings through record_changer_readings() (security definer),
-- which can only write 'auto' readings and never overwrites an owner's edit.

-- A photo accepted after the quality check rejected it (employee overrode
-- after two retakes) carries a note so the owner can see it was unclear.
alter table public.photos add column if not exists check_note text;

create table public.changer_readings (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.collection_entries(id) on delete cascade,
  counter text not null check (counter in ('lcd_left', 'lcd_right', 'red')),
  value integer not null check (value >= 0),
  source text not null default 'auto' check (source in ('auto', 'owner')),
  -- false when the reader wasn't sure of every digit; shown as "check this".
  confident boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (entry_id, counter)
);

create index on public.changer_readings (entry_id);

alter table public.changer_readings enable row level security;

create policy "changer_readings: owner only"
  on public.changer_readings for all
  using (public.is_owner())
  with check (public.is_owner());

-- p_readings: [{"counter": "lcd_left", "value": 19056, "confident": true}, ...]
-- Callable by the entry's own employee (right after submitting) or the owner.
-- Never overwrites a reading the owner has edited.
create or replace function public.record_changer_readings(
  p_entry_id uuid,
  p_readings jsonb
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  r jsonb;
begin
  if not (
    public.is_owner()
    or exists (
      select 1 from public.collection_entries e
      where e.id = p_entry_id and e.employee_id = auth.uid()
    )
  ) then
    raise exception 'not allowed';
  end if;

  for r in select * from jsonb_array_elements(p_readings)
  loop
    insert into public.changer_readings (entry_id, counter, value, source, confident)
    values (
      p_entry_id,
      r->>'counter',
      (r->>'value')::integer,
      'auto',
      coalesce((r->>'confident')::boolean, true)
    )
    on conflict (entry_id, counter) do update
      set value = excluded.value,
          confident = excluded.confident,
          updated_at = now()
      where public.changer_readings.source = 'auto';
  end loop;
end;
$$;

revoke all on function public.record_changer_readings(uuid, jsonb) from public;
grant execute on function public.record_changer_readings(uuid, jsonb) to authenticated;

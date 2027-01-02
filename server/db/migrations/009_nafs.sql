-- NAFS: what a person taught their suggestions. Off until they turn it on; never for children.
-- Only choices about educational content fit here: no text, no worship, no location, no time spent.
alter table memory_preferences add column suggestions boolean not null default false;

create table nafs_preferences (
  user_id uuid primary key references users(id) on delete cascade,
  prefs jsonb not null,
  updated_at timestamptz not null default now()
);

create table nafs_events (
  user_id uuid not null references users(id) on delete cascade,
  id text not null check (length(id) between 4 and 40),
  kind text not null check (kind in ('accepted','completed','more','less','not-now','helpful','not-helpful','too-easy','just-right','too-hard')),
  item text not null check (length(item) <= 100),
  code text not null check (length(code) <= 160),
  z real not null,
  beside text[] not null default '{}',
  -- What the engine expected when it showed this, to check its own confidence later.
  predicted real check (predicted between 0 and 1),
  learned boolean,
  at timestamptz not null,
  primary key (user_id, id)
);
create index nafs_events_at_idx on nafs_events(at);

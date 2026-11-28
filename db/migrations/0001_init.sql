-- Reserve Parking: initial schema (PostgreSQL / Supabase)
-- Money is stored in paise (integer). All times are timestamptz (UTC); malls carry their own time zone.

create extension if not exists btree_gist;

create table if not exists malls (
  id              text primary key,                 -- e.g. 'mall_gardens_galleria'
  slug            text not null unique,             -- used in URLs: /m/gardens-galleria
  name            text not null,
  area            text not null default '',         -- 'Sector 38A, Noida'
  city            text not null default '',
  address         text not null default '',
  maps_query      text not null default '',         -- what Google Maps should search for (parking entrance)
  arrival_note    text not null default '',         -- how to find the reserved section
  section_label   text not null default 'Reserved section',
  lat             double precision,
  lng             double precision,
  timezone        text not null default 'Asia/Kolkata',
  open_minute     integer not null default 600,     -- 10:00, minutes after local midnight
  close_minute    integer not null default 1380,    -- 23:00
  rate_paise_per_hour integer not null default 1000 check (rate_paise_per_hour > 0),
  max_hours       integer not null default 8 check (max_hours between 1 and 24),
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table if not exists spots (
  id            text primary key,                   -- '<mall_id>:A1'
  mall_id       text not null references malls(id) on delete cascade,
  code          text not null,                      -- 'A1'
  row_label     text not null,                      -- 'A'
  row_name      text not null default '',           -- 'Arrival'
  position      integer not null,                   -- 1..n within the row
  vehicle_type  text not null default 'car' check (vehicle_type in ('car','bike')),
  blocked       boolean not null default false,
  blocked_reason text,
  unique (mall_id, code)
);
create index if not exists spots_mall_idx on spots(mall_id);

create table if not exists profiles (
  user_id        text primary key,
  name           text,
  phone          text,
  vehicle_number text,
  updated_at     timestamptz not null default now()
);

create table if not exists bookings (
  id              text primary key,                 -- uuid
  code            text not null unique,             -- short human code 'RP-7K3Q9'
  pass_token      text not null unique,             -- secret put in the QR pass
  mall_id         text not null references malls(id),
  spot_id         text not null references spots(id),
  user_id         text not null,
  name            text not null,
  phone           text not null,
  vehicle_number  text not null,
  vehicle_type    text not null check (vehicle_type in ('car','bike')),
  start_at        timestamptz not null,
  end_at          timestamptz not null,
  block_end_at    timestamptz not null,             -- end_at + turnover buffer; used for overlap checks
  hours           integer not null check (hours > 0),
  amount_paid_paise integer not null default 0,
  status          text not null check (status in
                    ('pending_payment','confirmed','arrived','completed','cancelled','no_show','expired')),
  hold_expires_at timestamptz,                      -- unpaid holds are released after this
  arrived_at      timestamptz,
  checked_in_by   text,
  vacated_at      timestamptz,
  vacated_by      text,
  cancelled_at    timestamptz,
  issue_status    text check (issue_status in ('open','resolved')),
  issue_note      text,
  issue_resolution text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (end_at > start_at and block_end_at >= end_at)
);

-- The core guarantee: one spot can never have two live bookings whose times overlap.
-- Enforced by the database, so two people tapping "Reserve" at the same moment can't both win.
alter table bookings drop constraint if exists bookings_no_overlap;
alter table bookings add constraint bookings_no_overlap
  exclude using gist (spot_id with =, tstzrange(start_at, block_end_at, '[)') with &&)
  where (status in ('pending_payment','confirmed','arrived'));

create index if not exists bookings_user_idx on bookings(user_id, start_at desc);
create index if not exists bookings_mall_time_idx on bookings(mall_id, start_at);
create index if not exists bookings_live_idx on bookings(status) where status in ('pending_payment','confirmed','arrived');

create table if not exists payments (
  id                  text primary key,             -- uuid, also Razorpay receipt
  booking_id          text not null references bookings(id),
  user_id             text not null,
  kind                text not null check (kind in ('booking','extension')),
  hours               integer not null check (hours > 0),
  amount_paise        integer not null check (amount_paise > 0),
  status              text not null default 'created'
                        check (status in ('created','paid','failed','expired','refund_due','refunded')),
  provider            text not null check (provider in ('razorpay','mock')),
  provider_order_id   text unique,
  provider_payment_id text unique,
  prev_end_at         timestamptz,                  -- extensions: where to roll back to if unpaid
  prev_block_end_at   timestamptz,
  expires_at          timestamptz not null,
  paid_at             timestamptz,
  refunded_at         timestamptz,
  note                text,
  created_at          timestamptz not null default now()
);
create index if not exists payments_booking_idx on payments(booking_id);
create index if not exists payments_open_idx on payments(status, expires_at) where status = 'created';

create table if not exists events (
  id         bigserial primary key,
  mall_id    text,
  booking_id text,
  spot_id    text,
  actor      text not null,                         -- 'system' | user id | operator email/phone
  action     text not null,
  detail     text,
  created_at timestamptz not null default now()
);
create index if not exists events_mall_idx on events(mall_id, created_at desc);

-- The browser never talks to these tables directly (all access goes through the app's server),
-- so turn on row-level security with no policies: Supabase's public REST API then can't read them.
alter table malls    enable row level security;
alter table spots    enable row level security;
alter table profiles enable row level security;
alter table bookings enable row level security;
alter table payments enable row level security;
alter table events   enable row level security;

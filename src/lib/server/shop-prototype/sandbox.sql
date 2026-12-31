-- Local IBC sandbox and disposable test PostgreSQL only. Never part of deployment or Drizzle migrations.
create table if not exists ibc_test_stock (
 sku text primary key,
 available integer not null check (available between 0 and 9999),
 held integer not null default 0 check (held >= 0)
);
-- Each pending attempt becomes its own order on payment.
create table if not exists ibc_test_orders (
 attempt uuid primary key,
 cart text not null,
 origin text not null,
 items jsonb not null,
 created_at timestamptz not null default now(),
 session_id text unique,
 state text not null default 'held' check (state in ('held','paid','expired')),
 settled_at timestamptz
);

alter table ibc_test_orders add column if not exists fulfillment text not null default 'new'
 check (fulfillment in ('new','packed','fulfilled') and (state='paid' or fulfillment='new'));
alter table ibc_test_orders add column if not exists updated_by text;
alter table ibc_test_orders add column if not exists updated_at timestamptz;

alter table ibc_test_orders add column if not exists payment_intent text unique;
alter table ibc_test_orders add column if not exists refund_id text unique;
alter table ibc_test_orders add column if not exists refund_status text
 check (refund_status is null or (refund_status in ('pending','succeeded','failed') and state='paid'));
alter table ibc_test_orders add column if not exists refund_by text;
alter table ibc_test_orders add column if not exists refund_at timestamptz;
-- Pre-migration holds may already have had a request sent.
alter table ibc_test_orders add column if not exists create_requests integer not null default 1;
alter table ibc_test_orders alter column create_requests set default 0;
alter table ibc_test_orders add column if not exists checked_at timestamptz;

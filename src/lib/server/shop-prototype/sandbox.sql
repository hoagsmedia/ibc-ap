-- Local disposable PostgreSQL only. Never part of deployment or Drizzle migrations.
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

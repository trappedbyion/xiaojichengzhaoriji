-- ============================================================
-- 金币自律 · 云同步 — Supabase 建表脚本
-- 在 Supabase 控制台 → SQL Editor → New query → 粘贴执行一次
-- ============================================================

create table if not exists sync_data (
  code text primary key,          -- 同步码（两台设备用同一个）
  data jsonb not null,            -- 完整应用状态
  updated_at timestamptz not null default now()
);

-- 每次写入自动刷新 updated_at
create or replace function touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end $$ language plpgsql;

drop trigger if exists trg_sync_touch on sync_data;
create trigger trg_sync_touch before insert or update on sync_data
  for each row execute function touch_updated_at();

-- 开启行级安全（anon 角色可读写；安全性靠「同步码足够长且随机」）
alter table sync_data enable row level security;

drop policy if exists sync_all on sync_data;
create policy sync_all on sync_data for all using (true) with check (true);

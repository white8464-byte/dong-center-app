-- Supabase SQL Editor에 그대로 붙여넣고 Run 하세요.
-- (dong-center 관할 행정복지센터 지도 앱 영구 DB 스키마)

-- ============================================================
-- 1. 핵심 테이블
-- ============================================================

-- 계정
create table if not exists public.dc_users (
  user_id text primary key,
  display_id text not null,
  pw_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

-- 즐겨찾기
create table if not exists public.dc_favorites (
  id text primary key,
  owner_id text not null,
  name text not null,
  category text default '기관',
  address text default '',
  road_address text default '',
  phone text default '',
  memo text default '',
  lat double precision,
  lng double precision,
  url text default '',
  sido text default '',
  sigungu text default '',
  dong text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

-- 맛집
create table if not exists public.dc_restaurants (
  id text primary key,
  owner_id text not null,
  author text default '',
  dong text not null,
  name text not null,
  lat double precision,
  lng double precision,
  address text default '',
  url text default '',
  rating integer default 5,
  memo text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

-- 수동 추가 아파트
create table if not exists public.dc_custom_apartments (
  id text primary key,
  owner_id text not null,
  adm_cd text default '',
  sido text default '',
  sigungu text default '',
  dong text not null,
  name text not null,
  road_address text default '',
  address text default '',
  lat double precision,
  lng double precision,
  memo text default '',
  created_at timestamptz not null default now()
);

-- 건의사항
create table if not exists public.dc_feedback (
  id text primary key,
  author text default '익명',
  content text not null,
  status text default '접수',
  reply text default '',
  date timestamptz not null default now(),
  updated_at timestamptz
);

-- 공지사항
create table if not exists public.dc_notice (
  id integer primary key,
  version text default 'v1.20',
  enabled boolean default true,
  title text not null,
  body text not null,
  updated_at timestamptz not null default now()
);


-- ============================================================
-- 2. 민원서류 안내 가이드
-- ============================================================

-- 공용 가이드 상태
create table if not exists public.dc_guide_state (
  id integer primary key default 1,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'system'
);

-- 가이드 수정 이력
create table if not exists public.dc_guide_history (
  id text primary key,
  user_id text not null,
  action text not null default '수정',
  summary text default '',
  created_at timestamptz not null default now()
);

-- 아이디별 가이드 데이터
create table if not exists public.dc_guide_user_data (
  user_id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);


-- ============================================================
-- 3. 앱 설정 및 즐겨찾기 그룹
-- ============================================================

create table if not exists public.dc_app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.dc_favorite_groups (
  id text primary key,
  owner_id text not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);


-- ============================================================
-- 4. 기존 테이블 호환 컬럼 추가
-- ============================================================

-- 계정 상태·추천인·접속 시각·승인제
alter table public.dc_users
  add column if not exists status text not null default 'active',
  add column if not exists referrer_id text default '',
  add column if not exists last_active_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by text default '',
  add column if not exists recovery_code_hash text default '';

-- 맛집 전화번호
alter table public.dc_restaurants
  add column if not exists phone text default '';

-- 즐겨찾기 그룹명
alter table public.dc_favorites
  add column if not exists group_name text default '';


-- ============================================================
-- 5. 인덱스
-- ============================================================

create index if not exists idx_dc_favorites_owner
  on public.dc_favorites (owner_id);

create index if not exists idx_dc_restaurants_owner_dong
  on public.dc_restaurants (owner_id, dong);

create index if not exists idx_dc_custom_apts_owner_dong
  on public.dc_custom_apartments (owner_id, adm_cd, dong);

create index if not exists idx_dc_guide_history_created
  on public.dc_guide_history (created_at desc);

create index if not exists idx_dc_users_status
  on public.dc_users (status);

create index if not exists idx_dc_users_last_active
  on public.dc_users (last_active_at);

create index if not exists idx_dc_favorite_groups_owner
  on public.dc_favorite_groups (owner_id);


-- ============================================================
-- 6. 기본 설정
-- ============================================================

insert into public.dc_app_settings (key, value)
values ('signup_approval_required', '{"enabled": false, "threshold": 100}'::jsonb)
on conflict (key) do nothing;


-- ============================================================
-- 7. Row Level Security
-- ============================================================

-- 보안: 서버(service_role)에서만 접근하도록 RLS 활성화
-- (anon 키 직접 접근 차단)
alter table public.dc_users enable row level security;
alter table public.dc_favorites enable row level security;
alter table public.dc_restaurants enable row level security;
alter table public.dc_custom_apartments enable row level security;
alter table public.dc_feedback enable row level security;
alter table public.dc_notice enable row level security;
alter table public.dc_guide_state enable row level security;
alter table public.dc_guide_history enable row level security;
alter table public.dc_guide_user_data enable row level security;
alter table public.dc_app_settings enable row level security;
alter table public.dc_favorite_groups enable row level security;


-- ============================================================
-- 8. 권한
-- ============================================================

grant usage on schema public to service_role;

grant select, insert, update, delete
  on public.dc_guide_user_data, public.dc_guide_history
  to service_role;

grant select, insert, update, delete
  on public.dc_favorites, public.dc_favorite_groups
  to service_role;

grant select, insert, update, delete
  on public.dc_app_settings
  to service_role;

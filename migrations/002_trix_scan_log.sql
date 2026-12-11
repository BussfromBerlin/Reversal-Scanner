alter table scan_log
  add column if not exists trix3 double precision,
  add column if not exists trix5 double precision,
  add column if not exists trix_comment text;
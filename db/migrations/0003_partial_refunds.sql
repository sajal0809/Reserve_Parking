-- How much of a payment is (or was) refunded. NULL = the full amount (e.g. paid too late, bay already taken).
alter table payments add column if not exists refund_amount_paise integer check (refund_amount_paise is null or refund_amount_paise >= 0);

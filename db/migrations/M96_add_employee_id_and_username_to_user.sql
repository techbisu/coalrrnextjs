-- M96_add_employee_id_and_username_to_user.sql
-- Adds employee_id and username to public.user for ECL enterprise self-registration

ALTER TABLE public.user 
  ADD COLUMN IF NOT EXISTS employee_id VARCHAR(32) UNIQUE,
  ADD COLUMN IF NOT EXISTS username VARCHAR(64) UNIQUE;

CREATE INDEX IF NOT EXISTS idx_user_employee_id ON public.user(employee_id);
CREATE INDEX IF NOT EXISTS idx_user_username ON public.user(username);

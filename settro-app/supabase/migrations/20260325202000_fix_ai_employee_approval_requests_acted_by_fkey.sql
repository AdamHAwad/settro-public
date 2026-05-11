-- Repoint AI Employee approval request actor references from auth.users to app_users.
ALTER TABLE public.ai_employee_approval_requests
  DROP CONSTRAINT IF EXISTS ai_employee_approval_requests_acted_by_fkey,
  ADD CONSTRAINT ai_employee_approval_requests_acted_by_fkey
    FOREIGN KEY (acted_by) REFERENCES public.app_users(id) ON DELETE SET NULL;

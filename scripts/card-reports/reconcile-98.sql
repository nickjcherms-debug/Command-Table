-- Run once on Command Table after deploying the new status checks.
-- Requeue only Sower reports incorrectly closed without a recorded repair.
update public.card_reports
set status = 'needs_owner', updated_at = now()
where issue_number = 98 and card_name = 'Sower of Discord'
  and status = 'fixed' and pr_number is null
returning id, status;

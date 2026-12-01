-- Three more per-region form rules alongside business_emails_only: phone, company name
-- and the enquiry detail (message) can each be toggled mandatory. All default to true
-- (required), matching business_emails_only's existing default and today's behavior
-- (message was already effectively required in src/pages/api/lead.ts).
ALTER TABLE site_settings
  ADD COLUMN IF NOT EXISTS phone_mandatory BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS company_name_required BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enquiry_detail_mandatory BOOLEAN NOT NULL DEFAULT true;

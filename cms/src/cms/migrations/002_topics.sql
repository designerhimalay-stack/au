/* Starting topics: the categories already used on the live blogs. */
INSERT INTO topics (name, slug) VALUES
  ('AI Consulting', 'ai-consulting'),
  ('AI in Financial Services', 'ai-in-financial-services'),
  ('Application Modernisation', 'application-modernisation'),
  ('Artificial intelligence', 'artificial-intelligence'),
  ('Azure', 'azure'),
  ('Data & Analytics', 'data-analytics'),
  ('Dynamics 365', 'dynamics-365'),
  ('Generative AI', 'generative-ai'),
  ('Insurance', 'insurance'),
  ('Insurance Modernisation', 'insurance-modernisation'),
  ('Microsoft 365', 'microsoft-365'),
  ('Microsoft SharePoint', 'microsoft-sharepoint'),
  ('Conference', 'conference'),
  ('Webinar', 'webinar')
ON CONFLICT (name) DO NOTHING;

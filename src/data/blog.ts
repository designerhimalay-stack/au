// Posts on the live aptacloud.com blog (newest first), crawled 2026-10-27. Each
// post's feature image is in public/images/blog/posts/<slug>.jpg; the article
// itself stays on the live blog (https://aptacloud.com/blog/<slug>/).
// Titles are the published titles, kept as written.

import { REGION, local } from "@/brand/regions";
import { siteOrigin } from "@/lib/site-url";
import { asset } from "@/brand/brand";
import postMeta from "./blog/meta.json";
import { EMPTY_CMS, FALLBACK_POST_IMAGE, type CmsData } from "./cms";
// The AU build's trade terms (carrier → insurer, general contractor → head contractor) also apply to imported
// article text, which the build-time pass over source modules does not reach.
import { toAuTerms } from "../../tools/region/au-terms.mjs";

export type Post = { slug: string; title: string; category: string; date: string };

export const POSTS: Post[] = [
  { slug: "how-cloud-modernization-transforms-life-insurance-operations", title: "How Cloud Modernisation Transforms Life Insurance Operations", category: "Insurance Modernisation", date: "2026-10-23" },
  { slug: "life-insurance-administration-software-modern-vs-mainframe-2026", title: "Modern vs Mainframe Life Insurance Software", category: "Insurance Modernisation", date: "2026-10-22" },
  { slug: "what-is-a-policy-administration-system-insurance-cto-explainer", title: "What Is a Policy Administration System? The Insurance CTO’s 2026 Explainer", category: "Insurance Modernisation", date: "2026-10-16" },
  { slug: "life-insurance-modernization-a-cloud-first-approach", title: "Life Insurance Modernisation: A Cloud-First Approach", category: "Application Modernisation", date: "2026-10-14" },
  { slug: "how-to-avoid-wasting-ai-budget-an-enterprise-guide", title: "How to Stop Wasting AI Budget: Enterprise Guide", category: "AI Consulting", date: "2026-10-08" },
  { slug: "ai-in-insurance-underwriting-automated-underwriting-decision-time", title: "How AI in Insurance Underwriting Cuts Decision Time", category: "Insurance", date: "2026-09-30" },
  { slug: "evaluate-insurance-agency-management-software-2026", title: "How to Evaluate Insurance Agency Management Software: Feature and Cost Comparison", category: "Insurance", date: "2026-09-25" },
  { slug: "ai-agents-for-insurance-automating-underwriting-claims", title: "AI Agents for Insurance: Automating Underwriting & Claims", category: "Insurance Modernisation", date: "2026-09-23" },
  { slug: "ai-vs-traditional-automation-oil-and-gas-roi", title: "AI vs. Traditional Automation in Oil and Gas: ROI Comparison", category: "AI Consulting", date: "2026-09-17" },
  { slug: "best-predictive-maintenance-software-oil-gas", title: "8 Predictive Maintenance Software Tools for Oil & Gas Operations", category: "AI Consulting", date: "2026-09-15" },
  { slug: "agentic-ai-development-services-cost-breakdown-analysis", title: "Agentic AI Development Services: Cost Breakdown, Analysis, and ROI Framework", category: "AI Consulting", date: "2026-09-08" },
  { slug: "insurance-policy-management-2026-legacy-to-digital-platforms", title: "Insurance Policy Management in 2026: From Fragmented Legacy Systems to Unified Digital Platforms", category: "Insurance", date: "2026-09-03" },
  { slug: "policy-administration-modernization-cloud-native-saas-hybrid", title: "Policy Administration Modernisation: Cloud-Native vs. SaaS vs. Hybrid", category: "Insurance Modernisation", date: "2026-09-01" },
  { slug: "microsoft-fabric-power-bi-users-what-changes-what-stays-same", title: "Microsoft Fabric for Power BI Users: What Changes and What Stays the Same", category: "Microsoft SharePoint", date: "2026-08-25" },
  { slug: "microsoft-fabric-vs-azure-synapse-analytics-2026", title: "Microsoft Fabric vs Synapse Analytics | 2026 Guide", category: "Microsoft SharePoint", date: "2026-08-21" },
  { slug: "microsoft-fabric-explained-what-it-is-how-it-works", title: "Microsoft Fabric: Architecture & Overview", category: "Microsoft 365", date: "2026-08-18" },
  { slug: "ai-agents-for-insurance-2026-claims-underwriting-customer-service", title: "AI Agents for Insurance in 2026: Automating Claims, Underwriting and Customer Service", category: "AI Consulting", date: "2026-08-14" },
  { slug: "the-top-5-risks-of-legacy-insurance-systems", title: "5 Hidden Risks of Legacy Insurance Systems", category: "Insurance Modernisation", date: "2026-08-07" },
  { slug: "microsoft-defender-for-endpoint-plan1-plan2-xdr-comparison-2026", title: "Microsoft Defender for Endpoint in 2026: Plan 1 vs. Plan 2 vs. XDR, Features, Pricing and What Enterprises Actually Need", category: "Microsoft SharePoint", date: "2026-08-05" },
  { slug: "microsoft-dynamics-365-oil-gas-erp-maintenance-field-operations", title: "Microsoft Dynamics 365 for Oil & Gas: Connecting ERP, Maintenance, and Field Operations Without Rip-and-Replace", category: "Dynamics 365", date: "2026-07-29" },
  { slug: "legacy-application-to-web-insurance", title: "Modernising Legacy Insurance Apps to Web: A Guide", category: "Insurance", date: "2026-07-24" },
  { slug: "what-to-expect-from-an-ai-consulting-engagement-process-timeline", title: "What to Expect from an AI Consulting Engagement: Process & Timeline", category: "Artificial intelligence", date: "2026-07-22" },
  { slug: "agentic-workflow-automation-vs-traditional-rpa", title: "Building Agentic AI vs Traditional RPA: What’s Better?", category: "AI Consulting", date: "2026-07-17" },
  { slug: "agentic-ai-build-deploy-scale-custom-ai-agents-enterprise", title: "How to Build, Deploy & Scale Custom Enterprise AI Agents", category: "AI Consulting", date: "2026-07-10" },
  { slug: "ai-driven-compliance-tools-for-banks-and-insurance-companies", title: "AI-Driven Compliance Tools for Banks and Insurance Companies", category: "Artificial intelligence", date: "2026-07-06" },
  { slug: "mainframe-to-cloud-migration-roadmap-enterprise-it-leaders", title: "Mainframe to Cloud Migration Roadmap for Enterprise Leaders", category: "Insurance Modernisation", date: "2026-07-06" },
  { slug: "predictive-analytics-in-oil-gas-the-microsoft-azure-stack-making-it-real", title: "Predictive Analytics in Oil & Gas: The Microsoft Azure Stack Making It Real", category: "Artificial intelligence", date: "2026-06-15" },
  { slug: "from-excel-to-ai-how-businesses-are-modernizing-data-management", title: "From Excel to AI: How Businesses Are Modernising Data Management", category: "AI Consulting", date: "2026-06-11" },
  { slug: "how-to-choose-between-replatforming-and-re-architecting-legacy-apps", title: "How to Choose Between Replatforming and Re-Architecting Legacy Apps?", category: "Application Modernisation", date: "2026-05-12" },
  { slug: "how-cloud-native-applications-can-transform-your-operations", title: "How Cloud-Native Applications Can Transform Your Operations", category: "Application Modernisation", date: "2026-05-08" },
  { slug: "how-ai-can-help-reduce-manual-processes-by-40-or-more", title: "How AI Can Help Reduce Manual Processes", category: "Artificial intelligence", date: "2026-05-04" },
  { slug: "5-signs-your-business-is-ready-for-ai-integration", title: "5 Signs Your Business Is Ready for AI Integration", category: "Artificial intelligence", date: "2026-04-27" },
  { slug: "how-ai-consulting-accelerates-digital-transformation-for-mid-market-firms", title: "How AI Consulting Accelerates Digital Transformation for Mid-Market Firms", category: "Artificial intelligence", date: "2026-04-17" },
  { slug: "how-a-dallas-bank-can-achieve-soc-2-type-ii-in-6-months-on-azure", title: "How a Dallas Bank Can Achieve SOC 2 Type II in 6 Months on Azure", category: "AI in Financial Services", date: "2026-04-09" },
  { slug: "the-3-legacy-system-risks-that-will-kill-your-insurance-digital-transformation", title: "The 3 Legacy System Risks That Will Kill Your Insurance Digital Transformation", category: "Insurance Modernisation", date: "2026-04-08" },
  { slug: "how-mid-market-businesses-can-calculate-roi-before-starting-with-ai-2", title: "How Mid-Market Businesses Can Calculate ROI Before Starting With AI", category: "Artificial intelligence", date: "2026-03-18" },
  { slug: "modernization-vs-maintaining-legacy-apps", title: "Modernisation vs Maintaining Legacy Apps for Mid-Market Businesses", category: "Application Modernisation", date: "2026-03-18" },
  { slug: "what-does-a-hipaa-compliant-azure-environment-actually-look-like", title: "What Does a HIPAA-Compliant Azure Environment Actually Look Like?", category: "Azure", date: "2026-03-16" },
  { slug: "step-by-step-guide-to-migrating-your-web-applications-to-microsoft-azure-2", title: "Step-by-Step Guide to Migrating Your Web Apps to Microsoft Azure", category: "Azure", date: "2026-03-13" },
  { slug: "a-practical-timeline-for-implementing-ai-in-business", title: "A Practical Timeline For Implementing AI In Business", category: "Artificial intelligence", date: "2026-03-09" },
  { slug: "azure-vs-aws-mid-market-cloud-strategy", title: "Azure Hosting vs AWS: Which Platform Best Supports Mid-Market Business Growth?", category: "Azure", date: "2026-02-11" },
  { slug: "generative-ai-vs-agentic-ai-roi", title: "Generative AI vs. Agentic AI: Which Delivers better ROI for Your Business?", category: "Artificial intelligence", date: "2026-02-06" },
  { slug: "cloud-erp-efficiency-for-growing-businesses", title: "How Cloud-Based ERPs Improve Efficiency for Growing Businesses", category: "Dynamics 365", date: "2026-02-04" },
  { slug: "azure-security-configurations-for-businesses", title: "Securing Your Cloud: Azure Security Configurations Every Business Should Know", category: "Azure", date: "2026-02-03" },
  { slug: "ai-fix-hidden-inefficiencies-business-operations", title: "How AI Can Fix Hidden Inefficiencies in Your Operations", category: "Artificial intelligence", date: "2026-01-30" },
  { slug: "how-cloud-erp-supports-remote-teams", title: "How Cloud ERP Supports Remote Teams", category: "Dynamics 365", date: "2026-01-30" },
  { slug: "why-businesses-cant-ignore-application-modernization", title: "Why Businesses Can’t Afford to Ignore Application Modernisation", category: "Application Modernisation", date: "2026-01-30" },
  { slug: "cloud-erp-crm-for-modern-smbs", title: "Why Cloud ERP And CRM Are Key For Modern Small & Medium Businesses", category: "Dynamics 365", date: "2026-01-23" },
  { slug: "dynamics-365-over-quickbooks", title: "Inside the Microsoft ERP Ecosystem: Dynamics 365 vs QuickBooks", category: "Dynamics 365", date: "2026-01-22" },
  { slug: "aws-vs-azure-vs-gcp-legacy-app-migration", title: "Top Cloud Platforms for Legacy App Migration: AWS vs Azure vs GCP", category: "Application Modernisation", date: "2026-01-20" },
  { slug: "sharepoint-optimization-roi-mid-sized-businesses", title: "How Mid-Sized Companies Lose ROI Without SharePoint Optimisation", category: "Microsoft SharePoint", date: "2026-01-16" },
  { slug: "business-modernization-digital-transformation-strategy", title: "Future-Proofing Your Business: Why Modernisation Isn’t Optional", category: "Application Modernisation", date: "2026-01-15" },
  { slug: "ai-consulting-roi-measurement", title: "The ROI Equation: How to Measure Success in AI Consulting Projects", category: "Artificial intelligence", date: "2026-01-13" },
  { slug: "ai-driven-investment-strategies-portfolio-management", title: "AI-Driven Investment Strategies: The Future of Portfolio Management", category: "AI in Financial Services", date: "2026-01-09" },
  { slug: "avoid-sharepoint-sprawl-while-scaling-deployment", title: "How To Avoid SharePoint Sprawl While Scaling Your Deployment", category: "Microsoft SharePoint", date: "2026-01-06" },
  { slug: "ai-automation-modern-business-applications", title: "The Role of AI and Automation in Modernised Business Applications", category: "Application Modernisation", date: "2026-01-05" },
  { slug: "how-dynamics-365-unifies-sales-accounting-operations", title: "How Dynamics 365 Unifies Accounting, Sales, and Operations for Growing Businesses", category: "Dynamics 365", date: "2026-01-02" },
  { slug: "ai-myths-holding-growing-businesses-back", title: "5 AI Myths That Hold Growing Businesses Back", category: "Artificial intelligence", date: "2025-12-30" },
  { slug: "sharepoint-copilot-readiness-checklist", title: "Is Your SharePoint Environment Ready for Copilot? A Technical Readiness Checklist", category: "Microsoft SharePoint", date: "2025-12-29" },
  { slug: "azure-hosting-ai-iot-future-proof-architecture", title: "Azure Hosting for AI, IoT, and Future-Proof Architecture", category: "Azure", date: "2025-12-26" },
  { slug: "mid-sized-business-app-modernization", title: "How Mid-Sized Businesses Use App Modernisation to Stay Competitive", category: "Application Modernisation", date: "2025-12-23" },
  { slug: "ai-automation-banking-back-office-operations", title: "Using AI to Automate Back-Office Operations in Banks and Credit Unions", category: "AI in Financial Services", date: "2025-12-23" },
  { slug: "dynamics-365-business-central-vs-sap-business-one", title: "Dynamics 365 Business Central vs SAP Business One: Choosing the Right ERP for SMBs", category: "Dynamics 365", date: "2025-12-22" },
  { slug: "hidden-costs-poor-sharepoint-configuration", title: "The Hidden Costs of Poor SharePoint Configuration in Mid-Market Companies", category: "Microsoft SharePoint", date: "2025-12-19" },
];

/** India's own blog (aptacloud.com/in/blogs/), crawled 2026-11-14. Three posts had no feature image; they use the closest topic image. */
export const IN_POSTS: Post[] = [
  { slug: "generative-ai-use-cases-12-that-mid-sized-indian-companies-can-put-into-production", title: "Generative AI Use Cases: 12 That Mid-Sized Indian Companies Can Put Into Production", category: "Generative AI", date: "2026-11-12" },
  { slug: "power-bi-dashboard-examples-10-dashboards-mid-sized-indian-companies-use", title: "Power BI Dashboard Examples: 10 Dashboards Mid-Sized Indian Companies Use", category: "Data & Analytics", date: "2026-11-04" },
  { slug: "generative-ai-consulting-services-pilot-into-production", title: "Generative AI Consulting Services: Get a Pilot Into Production", category: "Generative AI", date: "2026-10-29" },
  { slug: "sharepoint-vs-confluence-vs-google-drive-indian-enterprises-2026", title: "SharePoint vs Confluence vs Google Drive: India Guide", category: "Microsoft SharePoint", date: "2026-10-22" },
  { slug: "legacy-systems-azure-ai-engaging-ai-consulting-firm-india", title: "From Legacy Systems to Azure AI: Guide", category: "AI Consulting", date: "2026-10-16" },
  { slug: "power-automate-sharepoint-streamlining-operations-for-enterprises-6aa7d8ad", title: "Power Automate + SharePoint: Streamlining Operations for Enterprises", category: "Microsoft SharePoint", date: "2026-10-08" },
  { slug: "ai-consulting-firm-vs-in-house-ai-team-roi-india", title: "AI Consulting Firm vs. In-House AI Team in India: ROI Comparison", category: "AI Consulting", date: "2026-09-25" },
  { slug: "what-is-ai-consulting-guide-indian-businesses", title: "What Is AI Consulting? Guide for Indian Businesses", category: "AI Consulting", date: "2026-09-23" },
  { slug: "top-ai-consulting-companies-india-how-to-choose", title: "Top AI Consulting Companies in India: How to Choose", category: "AI Consulting", date: "2026-09-17" },
  { slug: "the-top-sharepoint-adoption-mistakes-cios-see-in-enterprises-30a3871c", title: "The Top SharePoint Adoption Mistakes CIOs See in Enterprises", category: "Microsoft SharePoint", date: "2026-09-11" },
];

/** The UAE blog (aptacloud.com/uae/blogs/), crawled 2026-11-14. Left out: the WordPress
 *  "hello world" post and a Business Central post written for India. */
export const UAE_POSTS: Post[] = [
  { slug: "ai-strategy-roadmap-for-your-uae-business-from-idea-to-implementation", title: "AI Strategy Roadmap for Your UAE Business: From Idea to Implementation", category: "AI Consulting", date: "2026-07-13" },
  { slug: "top-10-features-of-business-central-that-every-erp-user-should-know", title: "Top 10 Features of Business Central That Every ERP User Should Know", category: "Dynamics 365", date: "2026-05-28" },
  { slug: "the-future-of-erp-why-microsoft-dynamics-365-business-central-is-leading-the-way", title: "The Future of ERP: Microsoft Dynamics 365 Business Central", category: "Dynamics 365", date: "2026-05-21" },
];

/** Excerpt and reading time per post (written by tools/blog/import.mjs). */
type Meta = Record<string, { excerpt: string; minutes: number }>;
const IMPORTED_META: Meta =
  REGION.id === "au"
    ? Object.fromEntries(Object.entries(postMeta as Meta).map(([k, v]) => [k, { ...v, excerpt: toAuTerms(v.excerpt) }]))
    : (postMeta as Meta);

/** A post as the blog pages show it: everything a card needs, ready to hand to a React island. */
export type PostCard = Post & { url: string; image: string; excerpt: string; minutes: number };

/** The blog for this region's site: the hand-written and imported posts plus the admin's posts for this region
 *  (an admin post replaces an imported one with the same slug). Pass the CMS data read for the request. */
export function blogWith(cms: CmsData) {
  const cmsSlugs = new Set(cms.posts.map((p) => p.slug));
  const cmsCover = new Map(cms.posts.map((p) => [p.slug, p.cover]));

  /** The posts the blog index lists, newest first. */
  const indexPosts: Post[] = [
    ...cms.posts.map(({ slug, title, category, date }) => ({ slug, title, category, date })),
    ...local({ us: POSTS, in: IN_POSTS, uae: UAE_POSTS }).filter((p) => !cmsSlugs.has(p.slug)),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const meta: Meta = {
    ...IMPORTED_META,
    ...Object.fromEntries(cms.posts.map((p) => [p.slug, { excerpt: p.excerpt, minutes: p.minutes }])),
  };

  /** This site's own article pages (`/blog/<slug>/`) cover its index posts; anything else stays on the live blog. */
  const hasPage = (slug: string) => indexPosts.some((p) => p.slug === slug) && slug in meta;
  // Posts with no page of their own on this site keep the old WordPress path (the regional ones
  // 301 to the new /blog/ route), so no link points at a domain baked into the code. Set
  // LEGACY_BLOG_ORIGIN to the old site's origin if you want those links to leave this domain.
  const legacyBlogOrigin = (process.env.LEGACY_BLOG_ORIGIN || siteOrigin()).replace(/\/+$/, "");
  const legacyPostUrl = (slug: string) =>
    IN_POSTS.some((p) => p.slug === slug)
      ? `${legacyBlogOrigin}/in/blogs/${slug}/`
      : UAE_POSTS.some((p) => p.slug === slug)
        ? `${legacyBlogOrigin}/uae/blogs/${slug}/`
        : `${legacyBlogOrigin}/blog/${slug}/`;
  const postUrl = (slug: string) => (hasPage(slug) ? asset(`/blog/${slug}/`) : legacyPostUrl(slug));
  const postImage = (slug: string) =>
    cmsSlugs.has(slug) ? (cmsCover.get(slug) ?? FALLBACK_POST_IMAGE) : `/images/blog/posts/${slug}.jpg`;
  const getPost = (slug: string) => {
    const p = indexPosts.find((x) => cmsSlugs.has(x.slug) && x.slug === slug) ?? POSTS.find((x) => x.slug === slug) ?? IN_POSTS.find((x) => x.slug === slug) ?? UAE_POSTS.find((x) => x.slug === slug);
    if (!p) throw new Error(`Unknown post: ${slug}`);
    return p;
  };
  const card = (p: Post): PostCard => ({ ...p, url: postUrl(p.slug), image: postImage(p.slug), excerpt: meta[p.slug]?.excerpt ?? "", minutes: meta[p.slug]?.minutes ?? 0 });

  return { indexPosts, meta, hasPage, postUrl, postImage, getPost, card };
}

const hand = blogWith(EMPTY_CMS);
/** The hand-written and imported posts only (what pages that are built ahead of time can link to). */
export const INDEX_POSTS: Post[] = hand.indexPosts;
export const POST_META: Meta = hand.meta;
export const hasPage = hand.hasPage;
export const postUrl = hand.postUrl;
export const postImage = hand.postImage;
export const getPost = hand.getPost;

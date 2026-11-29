// Company pages: every section of the live About, Careers, Blog, White Papers,
// and Events pages, rewritten to the guidelines. Live content that broke the
// guidelines or was wrong is left out and listed in docs/service-pages-review.md
// (NetSuite partner logo, "300+ global delivery locations", the white paper's
// mismatched highlights, an out-of-vertical healthcare event).

import { asset } from "@/brand/brand";
import { FALLBACK_EVENT_PHOTO, FALLBACK_PAPER_COVER, type CmsData } from "../../cms";
import type { Block, CompanyEvent, ServiceLayout } from "../types";
import { COMPANY_STATS } from "./shared";

const C = "/images/photos/company";

/** Office locations (live "Our Global Presence"). */
const OFFICES: Extract<Block, { kind: "offices" }>["items"] = [
  { country: "United States", flag: "us", city: "Richardson, TX", address: "801 E Campbell Rd, Ste 365, Richardson, TX 75081", timeZone: "America/Chicago", label: "Headquarters" },
  { country: "India", flag: "in", city: "Gurugram", address: "Platinum Tower, Unit 1024, Gurugram, Haryana 122018", timeZone: "Asia/Kolkata" },
  { country: "India", flag: "in", city: "Pune", address: "Almonte IT Park, Sprint Coworks, 6th Floor, Unit 622, Kharadi, Pune, Maharashtra 411014", timeZone: "Asia/Kolkata" },
  { country: "Mexico", flag: "mx", city: "Mexico City", timeZone: "America/Mexico_City" },
  // Client, 2026-11-20: Colombia on the About and Locations sections only (not the US home). City to confirm.
  { country: "Colombia", flag: "co", city: "Delivery team", timeZone: "America/Bogota" },
];

/** Events for this region's site: the admin's events, newest first. Pass the CMS data read for the request. */
export const eventsWith = (cms: CmsData): CompanyEvent[] =>
  [
    ...cms.events.map((e): CompanyEvent => ({
      slug: e.slug,
      name: e.name,
      start: e.start,
      end: e.end,
      venue: e.venue,
      city: e.city || e.venue,
      text: e.text,
      register: e.register,
      photo: e.photo ?? { src: FALLBACK_EVENT_PHOTO, alt: e.name, position: "50% 50%" },
    })),
  ].sort((a, b) => b.start.localeCompare(a.start));

type PaperItem = Extract<Block, { kind: "papers" }>["items"][number];

/** The admin's white papers for this region. */
export const paperItemsWith = (cms: CmsData): PaperItem[] =>
  cms.papers.map((p) => ({
    title: p.title,
    topic: p.topic,
    summary: p.summary,
    points: p.points,
    cover: p.cover ?? { src: FALLBACK_PAPER_COVER, alt: `Cover of ${p.title}` },
    href: p.href ? asset(p.href) : asset("/whitepaper/"),
  }));

export const COMPANY_LAYOUTS: Record<string, ServiceLayout> = {
  /* ─────────────────────────── About Us ─────────────────────────── */
  "about-us": {
    // The approved credentials (20+ years, 300+ clients, 200+ engineers, 4 delivery locations).
    stats: [...COMPANY_STATS, { value: 4, suffix: "", label: "Delivery locations" }],
    blocks: [
      {
        kind: "split",
        id: "our-story",
        tag: "Our story",
        icon: "team",
        heading: "Your team has already started. We take it to production.",
        body: [
          "AptaCloud works with mid-sized businesses in insurance, oil and gas, and engineering and construction. We help their teams move work faster with AI, and we modernise and connect the systems that AI depends on.",
          "Most of our clients come to us with something already under way: an AI pilot, a modernisation plan, or a cloud migration. We prove the value on their data with a proof of concept, then deliver in clear phases with senior, Microsoft-certified AI and cloud specialists, on the systems they already run.",
          "Our engineers work from the United States, India, Mexico, and Colombia, so delivery and support carry on around the clock.",
        ],
        photo: { src: `${C}/about-story.jpg`, alt: "Three colleagues discussing a project around a computer in the office", position: "55% 50%" },
      },
      {
        kind: "cards",
        id: "microsoft",
        style: "mark",
        tag: "Microsoft",
        icon: "team",
        heading: "What we do.",
        lead: "The Microsoft tools your teams use every day, set up and connected properly.",
        cols: 4,
        items: [
          { title: "Microsoft SharePoint", text: "Content managed and shared in one place, so teams find and work on the right documents together.", mark: "sharepoint", href: asset("/services/microsoft/sharepoint/") },
          { title: "Microsoft 365", text: "A complete set of productivity tools, set up so your people collaborate and work efficiently.", mark: "m365", href: asset("/services/microsoft/microsoft-365/") },
          { title: "Microsoft Copilot", text: "AI that takes on repetitive tasks and surfaces insight inside the tools your teams already use.", mark: "copilot", href: asset("/services/microsoft/copilot-studio/") },
          { title: "Power Platform", text: "Low-code apps, automated workflows, and data analysis, built on Microsoft's Power Platform.", mark: "powerPlatform", href: asset("/services/microsoft/power-platform/") },
        ],
      },
      {
        kind: "people",
        id: "leadership",
        tag: "Leadership",
        icon: "team",
        heading: "Meet our leadership team.",
        lead: "Executive guidance and technical leadership across our United States, India, Mexico, and Colombia engineering practices.",
        items: [
          {
            name: "Hemant Madaan",
            role: "Chief Executive Officer",
            badge: "Co-founder",
            photo: {
              src: `${C}/hemant-madaan.jpg`,
              alt: "Hemant Madaan, Chief Executive Officer at AptaCloud",
              position: "50% 18%",
            },
          },
          {
            name: "Naval Madaan",
            role: "Chief Operating Officer",
            badge: "Co-founder",
            photo: {
              src: `${C}/naval-madaan.jpg`,
              alt: "Naval Madaan, Chief Operating Officer at AptaCloud",
              position: "50% 20%",
            },
          },
          {
            name: "Jignesh Jayaswal",
            role: "Financial Controller",
            photo: {
              src: `${C}/jignesh-jayaswal.jpg`,
              alt: "Jignesh Jayaswal, Financial Controller at AptaCloud",
              position: "50% 18%",
            },
          },
          {
            name: "Ketki Naidu",
            role: "Human Resources",
            photo: {
              src: `${C}/ketki-naidu.jpg`,
              alt: "Ketki Naidu, Human Resources at AptaCloud",
              position: "50% 22%",
            },
          },
        ],
      },
      {
        kind: "cards",
        id: "partners",
        style: "icon",
        tag: "Partners",
        icon: "link",
        heading: "The technology partners we build with.",
        lead: "Microsoft is our main platform partner. We add Anthropic's AI models and Amazon Web Services where they fit the systems you already run.",
        cols: 3,
        items: [
          { title: "Microsoft", text: "Azure, Dynamics 365, Power BI, and Microsoft Fabric are where our senior specialists spend most of their time.", logo: "/images/partners/microsoft.svg" },
          { title: "Anthropic", text: "Claude models for AI that reads documents, reasons over your data, and works inside your workflows.", logo: "/images/partners/anthropic.svg" },
          { title: "Amazon Web Services", text: "Amazon Web Services for the workloads that already run there, or are better suited to it.", logo: "/images/partners/aws.svg" },
        ],
      },
      {
        kind: "posts",
        id: "articles",
        tag: "Blog",
        icon: "doc",
        heading: "From our blog.",
        items: [
          { slug: "how-cloud-modernization-transforms-life-insurance-operations", summary: "How cloud-native administration changes life insurance operations." },
          { slug: "life-insurance-administration-software-modern-vs-mainframe-2026", summary: "Modern and mainframe life insurance software, compared." },
          { slug: "what-is-a-policy-administration-system-insurance-cto-explainer", summary: "A primer on policy administration systems for insurance technology leaders." },
        ],
      },
      {
        kind: "events",
        id: "events",
        tag: "Events",
        icon: "clock",
        heading: "Where to meet us next.",
        past: [],
        all: asset("/events/"),
      },
      {
        kind: "offices",
        id: "locations",
        tag: "Global presence",
        icon: "target",
        heading: "Teams in the United States, India, Mexico, and Colombia.",
        lead: "Delivery and support carry on across time zones, wherever you are.",
        items: OFFICES,
      },
    ],
  },

  /* ─────────────────────────── Careers ─────────────────────────── */
  careers: {
    stats: COMPANY_STATS,
    blocks: [
      {
        kind: "jobs",
        id: "open-roles",
        tag: "Open roles",
        icon: "team",
        heading: "Current openings.",
        lead: "Every role we are hiring for right now, straight from our hiring system.",
        tone: "white",
        src: "https://oerp.otssolutions.com/widget/jobs/10345d209d020d1f5e2c77938a6ca9e9",
      },
      {
        kind: "offices",
        id: "locations",
        tag: "Where we work",
        icon: "target",
        heading: "Our offices.",
        lead: "Teams in the United States, India, Mexico, and Colombia.",
        items: OFFICES,
      },
    ],
  },

  /* ─────────────────────────── Blog ─────────────────────────── */
  blog: {
    stats: [],
    blocks: [{ kind: "blog", tag: "Articles", heading: "All articles" }],
  },

  /* ─────────────────────────── White Papers ─────────────────────────── */
  whitepaper: {
    stats: [],
    blocks: [
      {
        kind: "papers",
        id: "papers",
        tag: "White papers",
        icon: "doc",
        heading: "Our white papers.",
        lead: "Detailed guides you can read, share, and come back to.",
        items: [],
      },
      {
        kind: "posts",
        id: "articles",
        tag: "Related reading",
        icon: "doc",
        heading: "More on Azure.",
        items: [
          { slug: "azure-security-configurations-for-businesses", summary: "The Azure security settings every business should get right." },
          { slug: "step-by-step-guide-to-migrating-your-web-applications-to-microsoft-azure-2", summary: "A step-by-step plan for moving web applications to Azure." },
          { slug: "azure-vs-aws-mid-market-cloud-strategy", summary: "Azure and AWS compared for growing mid-sized businesses." },
        ],
      },
    ],
  },

  /* ─────────────────────────── Events ─────────────────────────── */
  events: {
    stats: [],
    blocks: [
      {
        kind: "events",
        id: "events",
        tag: "Events",
        icon: "clock",
        heading: "Upcoming and past events.",
        lead: "The conferences where you can meet AptaCloud's leadership.",
        past: [],
      },
    ],
  },
};

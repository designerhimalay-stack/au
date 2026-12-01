// US-only pages: the live aptacloud.com solution and service pages that sat
// outside the menu (linked from the segment pages' "Deep dive" cards and from
// inside other pages). Found missing on 2026-12-01 by checking the live page
// sitemap against the build; see regional/us/shared.ts for how they are built.

import type { ServiceLayout, ServicePage } from "../types";
import { CONSTRUCTION_SOLUTION_LAYOUTS, CONSTRUCTION_SOLUTION_PAGES } from "./us/construction";
import { INSURANCE_SOLUTION_LAYOUTS, INSURANCE_SOLUTION_PAGES } from "./us/insurance";
import { OILGAS_SOLUTION_LAYOUTS, OILGAS_SOLUTION_PAGES } from "./us/oilgas";
import { SERVICE_SOLUTION_LAYOUTS, SERVICE_SOLUTION_PAGES } from "./us/services";

export const US_ONLY_PAGES: ServicePage[] = [
  ...INSURANCE_SOLUTION_PAGES,
  ...OILGAS_SOLUTION_PAGES,
  ...CONSTRUCTION_SOLUTION_PAGES,
  ...SERVICE_SOLUTION_PAGES,
];

export const US_ONLY_LAYOUTS: Record<string, ServiceLayout> = {
  ...INSURANCE_SOLUTION_LAYOUTS,
  ...OILGAS_SOLUTION_LAYOUTS,
  ...CONSTRUCTION_SOLUTION_LAYOUTS,
  ...SERVICE_SOLUTION_LAYOUTS,
};

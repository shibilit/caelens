/**
 * Who runs the shop, as the policy pages state it.
 *
 * India's Consumer Protection (E-Commerce) Rules ask an online seller to show
 * its legal name, address, contact details and a grievance officer. None of
 * that is knowable from the code, and inventing it would be worse than
 * leaving it blank — so every field here is null until the owner fills it in,
 * and the policy pages show a visible "draft" notice for as long as any of
 * the required ones are missing.
 *
 * Fill these in, and have the policies read by someone qualified, before
 * taking real orders. The launch checklist in the README says the same.
 */
export interface BusinessDetails {
  /** The registered legal name, which may differ from the brand. */
  legalName: string | null;
  /** Registered address, one line per entry. */
  address: string[] | null;
  supportEmail: string | null;
  supportPhone: string | null;
  /** Hours someone answers, e.g. "Mon–Sat, 10am–6pm IST". */
  supportHours: string | null;
  /** GSTIN, once registered. */
  gstin: string | null;
  grievanceOfficer: { name: string; email: string } | null;
  /** City whose courts the terms name. */
  jurisdiction: string | null;
}

export const BUSINESS: BusinessDetails = {
  legalName: 'Muhammed Shibili',
  // TODO: the full street address and PIN code are still needed.
  address: ['Bangalore, India'],
  supportEmail: 'caelenswear@gmail.com',
  supportPhone: '+91 98478 56903',
  supportHours: '24×7, every day',
  gstin: null,
  grievanceOfficer: { name: 'Muhammed Shibili', email: 'caelenswear@gmail.com' },
  jurisdiction: 'Kochi',
};

/** The fields a policy cannot be published without. */
export function missingBusinessDetails(details: BusinessDetails = BUSINESS): string[] {
  const missing: string[] = [];

  if (!details.legalName) missing.push('legal name');
  if (!details.address?.length) missing.push('registered address');
  if (!details.supportEmail) missing.push('support email');
  if (!details.grievanceOfficer) missing.push('grievance officer');
  if (!details.jurisdiction) missing.push('jurisdiction');

  return missing;
}

/** Text for a field that has not been filled in, written so it reads as one. */
export function orPending(value: string | null | undefined, what: string): string {
  return value ?? `[${what} — to be confirmed]`;
}

export function publicInstitutionName(institution: {
  tradeName: string | null;
  companyName: string;
}): string {
  return institution.tradeName ?? institution.companyName;
}

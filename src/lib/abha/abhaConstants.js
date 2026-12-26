// Official NHA v1.4 ABHA enrollment terms and private-entity consent declarations
// Source: ABDM M1 documentation (CRT_ABHA_102)

export const ABHA_CONSENT_CODE = "abha-enrollment";
export const ABHA_CONSENT_VERSION = "1.4";

export const ABHA_TERMS_AND_CONDITIONS = `I, hereby declare that I am voluntarily sharing my Aadhaar number and demographic information issued by UIDAI, with National Health Authority (NHA) for the sole purpose of creation of ABHA number. I understand that my ABHA number can be used and shared for purposes as may be notified by ABDM from time to time including provision of healthcare services. Further, I am aware that my personal identifiable information (Name, Address, Age, Date of Birth, Gender and Photograph) may be made available to the entities working in the National Digital Health Ecosystem (NDHE) which inter alia includes stakeholders and entities such as healthcare professionals (e.g. doctors), facilities (e.g. hospitals, laboratories) and data fiduciaries (e.g. health programmes), which are registered with or linked to the Ayushman Bharat Digital Mission (ABDM), and various processes there under. I authorize NHA to use my Aadhaar number for performing Aadhaar based authentication with UIDAI as per the provisions of the Aadhaar (Targeted Delivery of Financial and other Subsidies, Benefits and Services) Act, 2016 for the aforesaid purpose. I understand that UIDAI will share my e-KYC details, or response of "Yes" with NHA upon successful authentication. I have been duly informed about the option of using other IDs apart from Aadhaar; however, I consciously choose to use Aadhaar number for the purpose of availing benefits across the NDHE. I am aware that my personal identifiable information excluding Aadhaar number / VID number can be used and shared for purposes as mentioned above. I reserve the right to revoke the given consent at any point of time as per provisions of Aadhaar Act and Regulations.`;

// Private entity wording: omits "government" from declarations 3 and 5 per ABDM M1 CRT_ABHA_102
export const ABHA_PRIVATE_DECLARATIONS = [
  {
    key: "aadhaar_voluntary",
    defaultChecked: false,
    requiredForAadhaar: true,
    text: 'I am voluntarily sharing my Aadhaar Number / Virtual ID issued by the Unique Identification Authority of India ("UIDAI"), and my demographic information for the purpose of creating an Ayushman Bharat Health Account number ("ABHA number") and Ayushman Bharat Health Account address ("ABHA Address"). I authorize NHA to use my Aadhaar number / Virtual ID for performing Aadhaar based authentication with UIDAI as per the provisions of the Aadhaar (Targeted Delivery of Financial and other Subsidies, Benefits and Services) Act, 2016 for the aforesaid purpose. I understand that UIDAI will share my e-KYC details, or response of "Yes" with NHA upon successful authentication.',
  },
  {
    key: "other_document",
    defaultChecked: false,
    requiredForAadhaar: false,
    text: 'I intend to create Ayushman Bharat Health Account Number ("ABHA number") and Ayushman Bharat Health Account address ("ABHA Address") using document other than Aadhaar.',
  },
  {
    key: "link_legacy_records",
    defaultChecked: false,
    requiredForAadhaar: true,
    text: "I consent to usage of my ABHA address and ABHA number for linking of my legacy (past) health records and those which will be generated during this encounter.",
  },
  {
    key: "share_records_provider",
    defaultChecked: false,
    requiredForAadhaar: true,
    text: "I authorize the sharing of all my health records with healthcare provider(s) for the purpose of providing healthcare services to me during this encounter.",
  },
  {
    key: "anonymized_public_health",
    defaultChecked: false,
    requiredForAadhaar: true,
    text: "I consent to the anonymization and subsequent use of my health records for public health purposes.",
  },
];

export const ABHA_ADDRESS_SUFFIX_SANDBOX = "@sbx";
export const ABHA_ADDRESS_SUFFIX_PROD = "@abdm";

export const validateAadhaarNumber = (raw) => {
  const digits = String(raw || "").replace(/\s|-/g, "");
  return /^\d{12}$/.test(digits);
};

export const maskAadhaar = (raw) => {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length <= 4) return digits;
  return `${"X".repeat(Math.max(digits.length - 4, 0))}${digits.slice(-4)}`;
};

export const validateAbhaAddressHandle = (rawHandle, suffix = "@sbx") => {
  const handle = String(rawHandle || "").trim().replace(/@(sbx|abdm)$/i, "");
  const fullLen = handle.length + suffix.length;
  const dotCount = (handle.match(/\./g) || []).length;
  const underscoreCount = (handle.match(/_/g) || []).length;
  const rules = [
    {
      id: "min_length",
      label: "Minimum 8 characters (including suffix)",
      met: fullLen >= 8,
    },
    {
      id: "max_length",
      label: "Maximum 18 characters (including suffix)",
      met: fullLen <= 18 && handle.length > 0,
    },
    {
      id: "chars",
      label: "Only letters, numbers, dot (.) and underscore (_)",
      met: handle.length > 0 && /^[A-Za-z0-9._]+$/.test(handle),
    },
    {
      id: "special_limit",
      label: "At most 1 dot (.) and/or 1 underscore (_)",
      met: dotCount <= 1 && underscoreCount <= 1,
    },
    {
      id: "edge_chars",
      label: "Cannot start or end with dot (.) or underscore (_)",
      met: handle.length > 0 && !/^[._]|[._]$/.test(handle),
    },
  ];
  return {
    handle,
    fullAddress: handle ? `${handle}${suffix}` : "",
    rules,
    valid: rules.every((r) => r.met),
  };
};

export const normalizeAbhaNumber = (raw) => {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length !== 14) return String(raw || "").trim();
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10, 14)}`;
};

export const normalizeDob = (profile) => {
  if (!profile) return null;
  if (profile.dob && /^\d{4}-\d{2}-\d{2}$/.test(String(profile.dob))) {
    return profile.dob;
  }
  const y = profile.yearOfBirth || profile.year_of_birth;
  const m = profile.monthOfBirth || profile.month_of_birth || "01";
  const d = profile.dayOfBirth || profile.day_of_birth || "01";
  if (y && /^\d{4}$/.test(String(y))) {
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const rawDob = String(profile.dateOfBirth || profile.dob || "").trim();
  const dmy = rawDob.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return null;
};

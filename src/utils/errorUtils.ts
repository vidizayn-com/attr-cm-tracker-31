/**
 * Utility for formatting Patient Save / Edit errors into clear, role-guided Turkish messages.
 * Prevents raw technical messages ('Failed to fetch', 'TypeError', 500, undefined, stack traces)
 * from being displayed to end users, while logging full technical context to developer logs.
 */

export type FormattedErrorResult = {
  title: string;
  isValidationError: boolean;
  userMessage: string;
  missingFields?: Array<{
    field: string;
    responsibleRole?: string;
  }>;
  nextAction: string;
  technicalDetails?: string;
};

/**
 * Maps raw field keys or Turkish field labels to responsible doctor roles
 */
export function getResponsibleRoleForField(fieldLabel: string): string {
  const f = fieldLabel.toLowerCase();

  if (f.includes("kardiyolog") || f.includes("cardiolog") || f.includes("eko") || f.includes("lvh") || f.includes("ef ") || f.includes("ivs") || f.includes("pw") || f.includes("la")) {
    return "Cardiologist";
  }
  if (f.includes("hematoloji") || f.includes("hematolog") || f.includes("immünfiksasyon") || f.includes("ife") || f.includes("hafif zincir") || f.includes("free light chain")) {
    return "Hematologist";
  }
  if (f.includes("nükleer tıp") || f.includes("nuclear") || f.includes("sintigrafi") || f.includes("scintigraphy")) {
    return "Nuclear Medicine Specialist";
  }
  if (f.includes("genetik") || f.includes("genetic") || f.includes("anomali")) {
    return "Geneticist";
  }
  if (f.includes("nöroloji") || f.includes("neurolog")) {
    return "Neurologist";
  }
  return "Responsible Physician";
}

/**
 * Standardizes any error during Patient Save / Edit operations
 */
export function formatPatientSaveError(error: any, contextInfo?: string): FormattedErrorResult {
  // Always log full raw error for developers
  console.error(`[Patient Save Error Log - ${contextInfo || "PatientEdit"}]`, error);

  let rawMsg = "";
  if (typeof error === "string") {
    rawMsg = error;
  } else if (error?.message) {
    rawMsg = String(error.message);
  } else if (error?.error?.message) {
    rawMsg = String(error.error.message);
  } else {
    rawMsg = JSON.stringify(error || "");
  }

  // 1) Catch network connection / fetch failure
  if (
    rawMsg.includes("Failed to fetch") ||
    rawMsg.includes("TypeError") ||
    rawMsg.includes("NetworkError") ||
    rawMsg.includes("Sunucuya bağlanılamadı") ||
    rawMsg.includes("Could not connect to the server")
  ) {
    return {
      title: "Server Connection Error",
      isValidationError: false,
      userMessage: "Patient record was not updated. A communication error occurred while connecting to the server.",
      nextAction: "Check your internet connection and server access, then try again.",
      technicalDetails: rawMsg,
    };
  }

  // 2) Catch missing primary cardiologist
  if (rawMsg.includes("Primary Cardiologist") || rawMsg.includes("primary_cardiologist") || rawMsg.includes("kardiyolog")) {
    return {
      title: "Missing Required Information",
      isValidationError: true,
      userMessage: "A primary cardiologist must be selected to complete the patient record.",
      missingFields: [
        { field: "Primary Cardiologist", responsibleRole: "Cardiologist" }
      ],
      nextAction: "Select a primary cardiologist and save again.",
    };
  }

  // 3) Email / phone problems. Decide from what the server actually said, not from the field name alone: any message that
  // merely contained "email" (for example "email cannot be empty") used to be reported as "another record has this email".
  const lowerMsg = rawMsg.toLowerCase();
  const mentionsEmail = lowerMsg.includes("email") || lowerMsg.includes("e-posta");
  const mentionsPhone = lowerMsg.includes("contactnumber") || lowerMsg.includes("phone");
  const isDuplicate = /already exists|already has|must be unique|already in use|already taken/.test(lowerMsg);

  if (isDuplicate && mentionsPhone && !mentionsEmail) {
    return {
      title: "Record Not Updated",
      isValidationError: true,
      userMessage: "Another record already has this phone number.",
      nextAction: "Check the phone number and try again.",
    };
  }

  // A bare "already exists" has always been shown as an email clash; a duplicate that names no field ("must be unique") is not guessed at.
  if (isDuplicate && (mentionsEmail || lowerMsg.includes("already exists"))) {
    return {
      title: "Record Not Updated",
      isValidationError: true,
      userMessage: "Another record already has this email address.",
      nextAction: "Check the email address and try again.",
    };
  }

  if (mentionsEmail && /cannot be empty|at least 1|is required|required field/.test(lowerMsg)) {
    return {
      title: "Record Not Updated",
      isValidationError: true,
      userMessage: "The email field cannot be saved empty.",
      nextAction: "Enter a valid email address, or leave the email field blank and save again.",
    };
  }

  if (mentionsEmail && /valid email|invalid|must be a valid/.test(lowerMsg)) {
    return {
      title: "Record Not Updated",
      isValidationError: true,
      userMessage: "The email address is not in a valid format.",
      nextAction: "Check the email address and try again.",
    };
  }

  // 4) 403 Forbidden / Authorization
  if (rawMsg.includes("Forbidden") || rawMsg.includes("yetki") || rawMsg.includes("outside your specialty") || rawMsg.includes("not linked to this patient") || rawMsg.includes("403")) {
    return {
      title: "Not Permitted",
      isValidationError: false,
      userMessage: "You do not have permission to change this field.",
      nextAction: "Only an authorised specialist can update this information.",
      technicalDetails: rawMsg,
    };
  }

  // 5) Generic fallback for unexpected backend or validation errors
  return {
    title: "Patient Record Not Updated",
    isValidationError: false,
    userMessage: "An error occurred while saving.",
    nextAction: "Check the fields you filled in. If the problem continues, contact your system administrator.",
    technicalDetails: rawMsg,
  };
}

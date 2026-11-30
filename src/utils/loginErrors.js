// Login / register error wording for the login form (shown inline, never
// in a browser pop-up). Part D. `phone` = this attempt used a mobile number,
// so the wording never mentions the internal email behind a mobile account.
export function authErrorMessage(code, { phone = false, fallback = "Something went wrong. Please try again." } = {}) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/invalid-login-credentials":
      return phone ? "Wrong mobile number or password." : "Wrong email or password.";
    case "auth/user-not-found":
      return phone ? "No account found for this mobile number. Create an account first." : "No account found for this email. Create an account first.";
    case "auth/email-already-in-use":
      return phone ? "This mobile number already has an account. Log in instead." : "This email already has an account. Log in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/invalid-email":
      return "That email doesn't look right.";
    case "auth/too-many-requests":
      return "Too many tries. Please wait a minute and try again.";
    case "auth/network-request-failed":
      return "No internet connection. Check your connection and try again.";
    case "auth/user-disabled":
      return "This account has been switched off. Please contact TIN.";
    default:
      return fallback;
  }
}

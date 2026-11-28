/**
 * WHAT IS KNOWN TO BE RED, and why: a light that trips on one of these keys
 * is printed as known and does not fail the balance test. Every entry is a
 * finding someone has seen and decided to live with for now; it says who and
 * when. A key no longer tripped should be deleted (the test says so).
 */
export const KNOWN: Readonly<Record<string, string>> = {};

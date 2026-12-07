"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AMBIGUOUS_STREAM_SUBCATEGORIES = exports.CASHFLOW_TYPE_DEFAULTS = exports.ALL_CATEGORY_NAMES = exports.EXPENSE_CATEGORY_NAMES = exports.FIXED_SUBCATEGORIES = exports.INCOME_CATEGORIES = exports.CATEGORIES = void 0;
exports.getCategoryType = getCategoryType;
exports.getSubcategoryType = getSubcategoryType;
exports.getDefaultStream = getDefaultStream;
exports.CATEGORIES = {
    "Food & Drink": ["Groceries", "Dining out", "Coffee", "Convenience store", "Alcohol"],
    "Transport": ["Train / IC card", "Taxi / Ride-share", "Shinkansen", "Flight", "Fuel / Parking"],
    "Housing": ["Rent", "Utilities", "Internet", "Mobile phone", "Condo fees"],
    "Health": ["Doctor", "Pharmacy", "Dental", "Gym"],
    "Personal Care": ["Haircut", "Clothing", "Cosmetics"],
    "Entertainment": ["Books / Manga", "Movies / Events", "Games", "Hobbies"],
    "Social": ["Gifts", "Dining with friends", "Charity"],
    "Travel": ["Flights", "Hotel", "Activities"],
    "Subscriptions": ["Streaming", "Software", "Other subscription"],
    "Family": ["Remittance", "International travel"],
    // Investing: capital deployed for future value (worldwide — not country-specific)
    // Pension contribution covers NISA/iDeCo (JP), 401k (US), ISA (UK), RRSP (CA), Super (AU), SSS (PH)
    "Investing": [
        "ETF / Index fund",
        "Stock purchase",
        "Crypto",
        "Bond / Fixed income",
        "Pension contribution",
        "Property purchase",
        "Education / Course",
        "Work tool",
        "Other investment",
    ],
    "Other": ["Other"],
};
exports.INCOME_CATEGORIES = {
    "Income": ["Salary", "Dividends", "Rental income", "Freelance", "Other income"],
};
// Fixed = predictable, same amount every month (rent, subscriptions, train pass)
// Variable = discretionary, changes month to month (dining, shopping, travel)
// Classification at subcategory level for accuracy
exports.FIXED_SUBCATEGORIES = new Set([
    // Housing — all fixed
    "Rent", "Utilities", "Internet", "Mobile phone", "Condo fees",
    // Transport — commuter pass is fixed, taxis are not
    "Train / IC card",
    // Health — gym membership is fixed
    "Gym",
    // Subscriptions — all fixed by definition
    "Streaming", "Software", "Other subscription",
    // Family — remittance is a recurring fixed obligation
    "Remittance",
    // Debt service — loan and mortgage payments are fixed monthly commitments
    "Loan payment", "Mortgage payment",
]);
function getCategoryType(category) {
    var _a;
    // Check if ALL subcategories of this category are fixed
    const subs = (_a = exports.CATEGORIES[category]) !== null && _a !== void 0 ? _a : [];
    if (subs.length > 0 && subs.every((s) => exports.FIXED_SUBCATEGORIES.has(s)))
        return "fixed";
    // Mixed categories (e.g. Transport has fixed train + variable taxi) → variable at category level
    return "variable";
}
function getSubcategoryType(subcategory) {
    return exports.FIXED_SUBCATEGORIES.has(subcategory) ? "fixed" : "variable";
}
exports.EXPENSE_CATEGORY_NAMES = Object.keys(exports.CATEGORIES);
exports.ALL_CATEGORY_NAMES = [...exports.EXPENSE_CATEGORY_NAMES, ...Object.keys(exports.INCOME_CATEGORIES)];
exports.CASHFLOW_TYPE_DEFAULTS = {
    // Income — all operational by default (dividends/rental override in QuickCapture)
    "Salary": "ocf", "Freelance": "ocf", "Other income": "ocf",
    "Dividends": "icf", "Rental income": "icf",
    // Food & Drink — operational
    "Groceries": "ocf", "Dining out": "ocf", "Coffee": "ocf",
    "Convenience store": "ocf", "Alcohol": "ocf",
    // Transport — operational
    "Train / IC card": "ocf", "Taxi / Ride-share": "ocf",
    "Shinkansen": "ocf", "Flight": "ocf", "Fuel / Parking": "ocf",
    // Housing — operational
    "Rent": "ocf", "Utilities": "ocf", "Internet": "ocf",
    "Mobile phone": "ocf", "Condo fees": "ocf",
    // Health — operational (gym = human capital maintenance)
    "Doctor": "ocf", "Pharmacy": "ocf", "Dental": "ocf", "Gym": "ocf",
    // Personal Care — operational
    "Haircut": "ocf", "Clothing": "ocf", "Cosmetics": "ocf",
    // Entertainment — operational
    "Books / Manga": "ocf", "Movies / Events": "ocf", "Games": "ocf", "Hobbies": "ocf",
    // Social — operational
    "Gifts": "ocf", "Dining with friends": "ocf", "Charity": "ocf",
    // Travel — operational (leisure travel = consumption, not investment)
    "Flights": "ocf", "Hotel": "ocf", "Activities": "ocf",
    // Subscriptions — operational
    "Streaming": "ocf", "Software": "ocf", "Other subscription": "ocf",
    // Family — operational
    "Remittance": "ocf", "International travel": "ocf",
    // Other
    "Other": "ocf",
    // Investing — ICF (worldwide subcategories, country-agnostic labels)
    "ETF / Index fund": "icf",
    "Stock purchase": "icf",
    "Crypto": "icf",
    "Bond / Fixed income": "icf",
    "Pension contribution": "icf", // NISA/iDeCo/JP, 401k/US, ISA/UK, RRSP/CA, Super/AU, SSS/PH
    "Property purchase": "icf",
    "Education / Course": "icf", // ambiguous — stream confirm fires at save
    "Work tool": "icf", // ambiguous — stream confirm fires at save
    "Other investment": "icf",
    // Financing — auto-tagged by liability payment modal
    "Loan payment": "fcf", "Mortgage payment": "fcf",
};
// Subcategories where the user should be asked to confirm the stream
// (12+ month useful life and potentially income-enabling)
exports.AMBIGUOUS_STREAM_SUBCATEGORIES = new Set([
    "Software", // could be tool (ICF) or subscription (OCF)
    "Other", // catch-all — ambiguous by definition
    "Hobbies", // could be skill-building (ICF) or recreation (OCF)
    "Education / Course", // small course = OCF, university tuition = ICF
    "Work tool", // cheap cable = OCF, professional camera = ICF
]);
function getDefaultStream(subcategory) {
    var _a;
    return (_a = exports.CASHFLOW_TYPE_DEFAULTS[subcategory]) !== null && _a !== void 0 ? _a : "ocf";
}

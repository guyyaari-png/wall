// Job function ("role") from the title, like the function filters on LinkedIn
// and Indeed, adapted to student and junior jobs in Israel.
// roleFor(title, department?) -> role id ('other' when nothing matches).
//
// Order matters: the first matching role wins, so specific roles (QA, cyber,
// data) come before broad ones (software, engineering).

export const ROLES = [
  { id: 'software', name_en: 'Software Development', name_he: 'פיתוח תוכנה' },
  { id: 'qa', name_en: 'QA & Testing', name_he: 'QA ובדיקות' },
  { id: 'data', name_en: 'Data, AI & Research', name_he: 'דאטה, AI ומחקר' },
  { id: 'hardware', name_en: 'Hardware, Chips & Embedded', name_he: 'חומרה, שבבים ואמבדד' },
  { id: 'engineering', name_en: 'Engineering', name_he: 'הנדסה' },
  { id: 'cyber', name_en: 'Cybersecurity', name_he: 'סייבר ואבטחת מידע' },
  { id: 'it', name_en: 'IT & Tech Support', name_he: 'IT ותמיכה טכנית' },
  { id: 'product', name_en: 'Product & Design', name_he: 'מוצר ועיצוב' },
  { id: 'sales', name_en: 'Sales & Business Development', name_he: 'מכירות ופיתוח עסקי' },
  { id: 'marketing', name_en: 'Marketing & Content', name_he: 'שיווק ותוכן' },
  { id: 'customer', name_en: 'Customer Success & Service', name_he: 'שירות והצלחת לקוחות' },
  { id: 'finance', name_en: 'Finance & Accounting', name_he: 'כספים וחשבונות' },
  { id: 'hr', name_en: 'HR & Recruiting', name_he: 'משאבי אנוש וגיוס' },
  { id: 'operations', name_en: 'Operations, Logistics & Production', name_he: 'תפעול, לוגיסטיקה וייצור' },
  { id: 'admin', name_en: 'Admin & Office', name_he: 'אדמיניסטרציה ומשרד' },
  { id: 'legal', name_en: 'Legal', name_he: 'משפטים' },
  { id: 'other', name_en: 'Other', name_he: 'אחר' },
];

// Hebrew letters are not \w, so build boundaries by hand.
const HE = '\\u0590-\\u05FF';
const B = `(?<![A-Za-z${HE}])`;
// Hebrew words may carry a one- or two-letter prefix: לשיווק, ברכש, והנדסה.
const HE_PREFIX = '(?:[והבלמשכ]{1,2})?';
const rx = (words) =>
  new RegExp(`${B}(?:${words.map((w) => (/^[\u0590-\u05FF]/.test(w) ? HE_PREFIX + w : w)).join('|')})`, 'iu');

// [role, title patterns]
const RULES = [
  ['finance', rx(['finance', 'financial', 'accounting', 'accountant', 'book ?keep', 'controller', 'payroll', 'treasury', 'tax\\b', 'audit', 'fp&a', 'billing', 'כספים', 'חשבונות', 'הנהלת חשבונות', 'חשב', 'מנהלת חשבונות', 'כלכל', 'תמחיר', 'בקרה כלכלית', 'שכר', 'ביקורת', 'מיסים', 'פיננס'])],
  ['qa', rx(['qa\\b', 'quality assurance', 'test(?:er|ing)?\\b', 'automation engineer', 'בודק', 'בדיקות', 'בדיקת תוכנה'])],
  // "SoC" (system on chip) is hardware; only a Security Operations Center job is cyber.
  ['cyber', rx(['cyber', 'security', 'soc (?:analyst|tier|team|operator|specialist)', 'tier[ -]?\\d+ soc', 'penetration', 'pentest', 'סייבר', 'אבטחת מידע', 'מב"ט', 'מאבטח מידע'])],
  // Checked before data, whose 'ai' would take "Social Media Specialist AI".
  ['marketing', rx(['social media', 'copywrit'])],
  ['data', rx(['data', 'analyst', 'analytics', 'bi\\b', 'business intelligence', 'machine learning', 'ml\\b', 'ai\\b', 'algorithm', 'research', 'scientist', 'annotat', 'דאטה', 'אנליסט', 'מנתח', 'נתונים', 'אלגוריתם', 'מחקר', 'חוקר', 'סטטיסט', 'כלכלן'])],
  ['hardware', rx(['hardware', 'electronic', 'electrical', 'embedded', 'firmware', 'fpga', 'asic', 'vlsi', 'chip', 'silicon', 'soc\\b', 'verification', 'digital design', 'physical design', 'layout design', 'analog', 'rf\\b', 'pcb', 'board design', 'חומרה', 'אלקטרוני', 'חשמל', 'אמבדד', 'משובץ', 'שבב', 'וריפיקציה', 'מעגלים'])],
  ['software', rx(['software', 'sw\\b', 'developer', 'develop(?:ment)? engineer', 'programmer', 'full[ -]?stack', 'back[ -]?end', 'front[ -]?end', 'devops', 'sre\\b', 'cloud engineer', 'mobile', 'android', 'ios\\b', 'web', 'c\\+\\+', 'c#', 'java', 'python', '\\.net', 'php', 'react', 'node', 'rpa', 'uipath', 'crm dynamics', 'מפתח', 'פיתוח תוכנה', 'תוכנה', 'תכנת', 'מתכנת', 'פול ?סטאק', 'דבאופס'])],
  ['it', rx(['it\\b', 'helpdesk', 'help desk', 'technical support', 'tech support', 'support engineer', 'product support', 'system administrator', 'sysadmin', 'network', 'desktop support', 'pc tech', 'tier[ -]?1', 'תמיכה טכנית', 'תומכ', 'טכנאי\\S*\\s+(?:מחשב|מערכות|pc|רשת|it)', 'סיסטם', 'מערכות מידע', 'מחשוב', 'רשתות', 'הלפדסק'])],
  ['product', rx(['product', 'ux\\b', 'ui\\b', 'designer', 'design\\b', 'graphic', 'מוצר', 'מעצב', 'עיצוב', 'גרפיק'])],
  ['sales', rx(['sales', 'account executive', 'account manager', 'business development', 'bdr\\b', 'sdr\\b', 'partnership', 'pre-?sales', 'solutions engineer', 'מכירות', 'מוכרן', 'איש מכירות', 'פיתוח עסקי', 'נציג מכירות', 'קמעונאות', 'סחר'])],
  ['marketing', rx(['marketing', 'content', 'social media', 'seo\\b', 'ppc\\b', 'growth', 'brand', 'communications', 'pr\\b', 'copywrit', 'user acquisition', 'campaign', 'שיווק', 'תוכן', 'מדיה', 'קופירייט', 'מיתוג', 'דוברות', 'קמפיינ'])],
  ['customer', rx(['customer', 'client', 'success', 'service', 'support (?:specialist|representative|agent)', 'call center', 'שירות', 'לקוחות', 'מוקד', 'נציג'])],
  ['hr', rx(['hr\\b', 'human resources', 'recruit', 'talent', 'people (?:partner|operations)', 'employee experience', 'משאבי אנוש', 'גיוס', 'מגייס', 'השמה', 'רווחה', 'פיתוח ארגוני', 'מראיינ', 'הון אנושי', 'הון האנושי'])],
  ['legal', rx(['legal', 'lawyer', 'counsel', 'paralegal', 'compliance', 'משפט', 'עורך דין', 'עו"ד', 'מתמחה במשרד'])],
  ['engineering', rx(['engineer', 'mechanical', 'industrial', 'civil', 'aerodynamic', 'aerospace', 'chemical', 'process', 'manufacturing engineer', 'systems? engineer', 'bim\\b', 'cad\\b', 'ie\\b', 'aero', 'control', 'servo', 'calibration', 'מהנדס', 'הנדסת', 'מכונות', 'תעשייה וניהול', 'אווירונאוט', 'אווירודינמ', 'הנדסאי', 'תיכון', 'מבנה', 'כימיה', 'חומרים', 'כיול', 'מדידות', 'ארכיטקטורת מערכת'])],
  ['operations', rx(['operations', 'logistic', 'supply chain', 'procurement', 'purchasing', 'buyer', 'planner', 'warehouse', 'production', 'operator', 'forklift', 'technician', 'maintenance', 'quality', 'safety', 'driver', 'תפעול', 'לוגיסטי', 'רכש', 'קניין', 'פלנר', 'מחסנ', 'מלגז', 'ייצור', 'מפעיל', 'אחזקה', 'איכות', 'בטיחות', 'נהג', 'שרשרת אספקה', 'ספקים', 'pmo\\b', 'project coordinator', 'טכנולוג', 'מעבדה', 'כבאי', 'חובש', 'ביטחון', 'מאבטח', 'טכנאי'])],
  ['admin', rx(['admin', 'office', 'secretary', 'receptionist', 'coordinator', 'assistant', 'clerk', 'data entry', 'אדמיניסטר', 'מזכיר', 'משרד', 'רכז', 'רכזת', 'עוזר', 'פקיד', 'קבלה', 'לשכה'])],
];

// Department / function names from the job source, when the title says little.
const DEPARTMENTS = [
  ['software', /r&d|engineering|development|software/i],
  ['sales', /sales|business development/i],
  ['marketing', /marketing/i],
  ['customer', /customer|support|service/i],
  ['finance', /finance|accounting/i],
  ['hr', /people|human|hr\b|talent/i],
  ['product', /product|design/i],
  ['data', /data|research|analytics/i],
  ['operations', /operations|logistics|production|supply/i],
  ['legal', /legal/i],
  ['it', /\bit\b|information technology/i],
];

export function roleFor(title = '', department = '') {
  const t = String(title || '').replace(/[׳’]/g, "'").replace(/[״“”]/g, '"');
  for (const [role, re] of RULES) if (re.test(t)) return role;
  const d = String(department || '');
  for (const [role, re] of RULES) if (re.test(d)) return role;
  for (const [role, re] of DEPARTMENTS) if (re.test(d)) return role;
  return 'other';
}

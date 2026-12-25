// Normalised field taxonomy + synonym dictionary (Level 2 of the hybrid mapping engine).
// Add a new field type by adding one entry here — no engine change needed.
export interface Entry {
  key: string; label: string;
  syn: string[];       // phrases matched exactly OR as whole-word substrings
  exact?: string[];    // phrases matched only when the whole text equals them (short/ambiguous words)
  neg?: string[];      // if any of these words appear, the score is heavily reduced
  ac?: string[];       // HTML autocomplete tokens
  sensitive?: boolean; // confidence is capped below auto-fill band: user must review
}
const E = (key: string, label: string, syn: string[], extra: Partial<Entry> = {}): Entry => ({ key, label, syn, ...extra });

export const TAXONOMY: Entry[] = [
  E('FIRST_NAME', 'First name', ['first name', 'given name', 'forename', 'legal first name', 'candidate first name', 'given names'], { exact: ['first', 'fname', 'given'], ac: ['given-name'] }),
  E('MIDDLE_NAME', 'Middle name', ['middle name', 'middle initial', 'additional name'], { ac: ['additional-name'] }),
  E('LAST_NAME', 'Last name', ['last name', 'family name', 'surname', 'legal last name', 'candidate last name'], { exact: ['last', 'lname'], ac: ['family-name'] }),
  E('FULL_NAME', 'Full name', ['full name', 'your name', 'candidate name', 'legal name', 'applicant name', 'complete name'], { exact: ['name', 'fullname'], ac: ['name'],
    neg: ['company', 'employer', 'organization', 'school', 'university', 'college', 'file', 'user', 'referral', 'reference', 'manager', 'job', 'institution', 'preferred', 'nick', 'first', 'last', 'middle', 'family', 'given', 'surname', 'emergency', 'father', 'mother', 'spouse', 'referrer'] }),
  E('PREFERRED_NAME', 'Preferred name', ['preferred name', 'nickname', 'preferred first name', 'known as', 'name you go by']),
  E('EMAIL', 'Email', ['email', 'e mail', 'email address', 'mail id', 'email id', 'contact email', 'work email', 'personal email', 'electronic mail'], { ac: ['email'], neg: ['referral', 'referrer', 'friend', 'recruiter'] }),
  E('PHONE', 'Phone', ['phone', 'phone number', 'mobile', 'mobile number', 'mobile phone', 'contact number', 'telephone', 'cell phone', 'cellphone', 'contact no', 'mobile no', 'phone no', 'whatsapp number', 'primary phone'], { exact: ['tel', 'cell', 'mobile'], ac: ['tel', 'tel-national'],
    neg: ['device type', 'phone type', 'country code', 'extension', 'emergency', 'alternate', 'secondary', 'reference', 'referral'] }),
  E('PHONE_TYPE', 'Phone type', ['phone device type', 'phone type', 'device type', 'type of phone']),
  E('PHONE_COUNTRY_CODE', 'Phone country code', ['country code', 'phone country code', 'country phone code', 'dial code', 'isd code', 'calling code'], { ac: ['tel-country-code'] }),
  E('DOB', 'Date of birth', ['date of birth', 'birth date', 'birthday', 'birthdate', 'd o b'], { exact: ['dob'], ac: ['bday'] }),
  E('GENDER', 'Gender', ['gender', 'sex', 'gender identity'], { ac: ['sex'] }),
  E('ADDRESS', 'Address', ['address', 'street address', 'address line 1', 'address line', 'mailing address', 'residential address', 'home address', 'street'], { ac: ['street-address', 'address-line1'],
    neg: ['email', 'e mail', 'mail', 'website', 'web', 'url', 'ip', 'referral', 'company', 'employer', 'line 2'] }),
  E('CURRENT_LOCATION', 'Current location', ['current location', 'present location', 'current city', 'where are you based', 'where do you live', 'current residence', 'based in', 'city of residence', 'current place', 'current location city'], { exact: ['location'],
    neg: ['preferred', 'desired', 'relocate', 'relocation', 'job location', 'work location', 'office', 'willing', 'interest'] }),
  E('CITY', 'City', ['city', 'town', 'city town'], { exact: ['city', 'town'], ac: ['address-level2'], neg: ['preferred'] }),
  E('STATE', 'State', ['state', 'province', 'state province', 'state or province', 'region', 'county'], { exact: ['state', 'province'], ac: ['address-level1'] }),
  E('COUNTRY', 'Country', ['country', 'country region', 'country of residence'], { exact: ['country'], ac: ['country', 'country-name'], neg: ['code', 'phone', 'citizen', 'authorized', 'authorised', 'work', 'birth'] }),
  E('POSTAL_CODE', 'Postal code', ['zip code', 'postal code', 'pin code', 'pincode', 'postcode', 'zip', 'post code', 'zipcode'], { exact: ['zip', 'pin'], ac: ['postal-code'] }),
  E('LINKEDIN', 'LinkedIn', ['linkedin', 'linkedin url', 'linkedin profile', 'linked in', 'linkedin profile url']),
  E('GITHUB', 'GitHub', ['github', 'github url', 'github profile', 'git hub']),
  E('PORTFOLIO', 'Portfolio', ['portfolio', 'portfolio url', 'portfolio link', 'portfolio website', 'work samples', 'behance', 'dribbble']),
  E('WEBSITE', 'Website', ['website', 'personal website', 'web site', 'personal site', 'homepage', 'home page', 'blog', 'other website', 'web address'], { exact: ['url', 'link'], ac: ['url'], neg: ['linkedin', 'github', 'portfolio', 'company', 'employer'] }),
  E('CURRENT_COMPANY', 'Current company', ['current company', 'current employer', 'present company', 'present employer', 'company name', 'employer', 'current organization', 'current organisation', 'most recent company', 'most recent employer', 'organization', 'organisation', 'last company', 'latest company', 'company'], { exact: ['company', 'employer', 'organization'], ac: ['organization'] }),
  E('CURRENT_TITLE', 'Current job title', ['job title', 'current job title', 'current title', 'current designation', 'designation', 'current role', 'position title', 'present designation', 'current position', 'role title', 'professional title', 'headline', 'occupation'], { exact: ['title', 'role', 'position'], ac: ['organization-title'], neg: ['desired', 'applying', 'applied'] }),
  E('TOTAL_EXPERIENCE', 'Total experience', ['total experience', 'years of experience', 'total years of experience', 'experience in years', 'work experience in years', 'total work experience', 'overall experience', 'relevant experience', 'total it experience', 'years in current profession', 'professional experience', 'experience years', 'how many years of experience', 'years experience', 'total exp', 'yrs of experience', 'exp in years', 'total relevant experience', 'work experience'], { exact: ['experience', 'exp', 'years'] }),
  E('SKILLS', 'Skills', ['skills', 'primary skills', 'key skills', 'technical skills', 'core skills', 'skill set', 'skillset', 'top skills', 'secondary skills', 'add new skill', 'tech stack', 'technologies'], { exact: ['skill'] }),
  E('CERTIFICATIONS', 'Certifications', ['certifications', 'certification', 'certificates', 'licenses and certifications']),
  E('DEGREE', 'Degree', ['degree', 'highest degree', 'highest qualification', 'qualification', 'education level', 'level of education', 'highest education', 'degree type'], { exact: ['degree', 'qualification'] }),
  E('UNIVERSITY', 'University', ['university', 'college', 'school', 'institution', 'institute', 'school name', 'university name', 'college name', 'alma mater'], { exact: ['school', 'college', 'university'] }),
  E('FIELD_OF_STUDY', 'Field of study', ['field of study', 'major', 'specialization', 'specialisation', 'discipline', 'branch', 'stream']),
  E('GRADUATION_YEAR', 'Graduation year', ['graduation year', 'year of graduation', 'year of passing', 'passing year', 'graduation date', 'year graduated']),
  E('GPA', 'GPA', ['gpa', 'cgpa', 'grade point average', 'percentage', 'marks'], { exact: ['gpa', 'cgpa', 'grade'] }),
  E('CURRENT_SALARY', 'Current salary', ['current salary', 'current ctc', 'current compensation', 'present salary', 'current annual salary', 'current package', 'current pay', 'current remuneration', 'existing salary', 'current fixed ctc', 'current annual ctc', 'last drawn salary', 'last drawn ctc', 'present ctc', 'current base salary', 'current gross salary', 'current annual compensation', 'what is your current salary', 'what s your current ctc'],
    { exact: ['ctc', 'salary'], sensitive: true, neg: ['expected', 'desired', 'expect', 'offered', 'offer'] }),
  E('EXPECTED_SALARY', 'Expected salary', ['expected salary', 'expected ctc', 'expected pay', 'expected compensation', 'desired salary', 'desired pay', 'salary expectations', 'salary expectation', 'compensation expectations', 'desired remuneration', 'expected annual salary', 'expected annual ctc', 'desired compensation', 'expected package', 'expected base salary', 'salary requirements', 'pay expectations', 'expected remuneration', 'expected annual compensation', 'ectc', 'desired ctc', 'desired annual salary', 'what s your expected ctc'], { sensitive: true }),
  E('OFFERED_SALARY', 'Offered salary', ['offered ctc', 'offered salary', 'offered package', 'offered compensation', 'highest offer', 'offer amount'], { sensitive: true }),
  E('CURRENCY', 'Currency', ['currency', 'salary currency']),
  E('NOTICE_PERIOD', 'Notice period', ['notice period', 'notice period in days', 'mention your notice period', 'notice period days'], { exact: ['notice'], neg: ['serving', 'last working'] }),
  E('SERVING_NOTICE', 'Serving notice', ['serving notice period', 'serving notice', 'currently serving notice', 'are you serving notice', 'serving your notice period', 'on notice', 'are you currently serving notice period']),
  E('LAST_WORKING_DAY', 'Last working day', ['last working day', 'last working date', 'lwd', 'last day of work', 'relieving date', 'resignation date', 'last day at current employer']),
  E('OFFER_IN_HAND', 'Offer in hand', ['any offer in hand', 'offer in hand', 'do you have any offers', 'any other offers', 'holding offer', 'existing offer', 'any current offer', 'do you have an offer']),
  E('JOINING_TIME', 'Joining time', ['earliest joining', 'available to join', 'earliest start date', 'joining time', 'how soon can you join', 'availability', 'available from', 'date available', 'earliest available date', 'when can you start', 'time to join', 'joining period', 'expected joining', 'expected date of joining', 'earliest joining weeks', 'days to join', 'available start date'], { neg: ['previous', 'employment'] }),
  E('PREFERRED_LOCATION', 'Preferred location', ['preferred location', 'preferred locations', 'desired location', 'preferred work location', 'location preference', 'preferred city', 'preferred job location', 'locations of interest', 'preferred office']),
  E('WORK_MODE', 'Work mode', ['work mode', 'work arrangement', 'remote hybrid', 'remote or onsite', 'preferred work mode', 'work preference', 'working model', 'remote hybrid or onsite']),
  E('EMPLOYMENT_TYPE', 'Employment type', ['employment type', 'job type', 'type of employment', 'full time part time', 'preferred employment type', 'contract type']),
  E('WORK_AUTHORIZATION', 'Work authorization', ['authorized to work', 'legally authorized', 'work authorization', 'eligible to work', 'legally eligible', 'right to work', 'work permit', 'authorised to work', 'legally permitted to work', 'work eligibility'], { sensitive: true }),
  E('SPONSORSHIP', 'Sponsorship', ['sponsorship', 'visa sponsorship', 'require sponsorship', 'need visa', 'visa support', 'work visa', 'require visa'], { sensitive: true }),
  E('RELOCATION', 'Relocation', ['ready to relocate', 'willing to relocate', 'open to relocation', 'relocate', 'relocation', 'open to relocate', 'can you relocate']),
  E('RESUME', 'Resume', ['resume', 'cv', 'attach resume', 'upload resume', 'curriculum vitae', 'resume cv', 'upload cv', 'attach cv', 'resume file', 'upload your resume', 'your resume', 'resume upload'], { exact: ['resume', 'cv'], neg: ['cover', 'additional', 'other', 'supporting'] }),
  E('COVER_LETTER', 'Cover letter', ['cover letter', 'covering letter', 'letter of interest', 'motivation letter', 'upload cover letter']),
  E('ADDITIONAL_DOCUMENT', 'Additional document', ['additional documents', 'other documents', 'supporting documents', 'attachments', 'add attachment', 'additional attachments']),
  E('WHY_COMPANY', 'Why this company', ['why do you want to work here', 'why do you want to work for', 'why this company', 'why us', 'why are you interested in this company', 'why do you want to join us', 'why do you want to work at', 'what interests you about this company', 'why join', 'why are you interested in working']),
  E('WHY_ROLE', 'Why this role', ['why are you interested in this role', 'why this role', 'why are you interested in this position', 'why this position', 'what interests you about this role', 'why are you applying', 'why did you apply', 'why do you want this job', 'why do you want this role', 'what attracts you to this role']),
  E('WHY_HIRE', 'Why hire you', ['why should we hire you', 'why should we hire', 'what makes you a good fit', 'why are you a good fit', 'why are you the best candidate', 'what value would you bring']),
  E('ABOUT_YOU', 'About you', ['tell us about yourself', 'about yourself', 'tell me about yourself', 'introduce yourself', 'professional summary', 'profile summary', 'about you', 'brief introduction', 'describe yourself', 'short bio'], { exact: ['summary', 'bio'] }),
  E('REFERRAL_SOURCE', 'How did you hear', ['how did you hear about us', 'how did you hear about this job', 'how did you hear', 'where did you hear about us', 'referral source', 'how did you find us', 'how did you learn about this position', 'job source', 'source of application', 'hear about us'], { exact: ['source'] }),
  E('REFERRAL_EMAIL', 'Referral employee', ['referral employee email', 'referral email', 'referrer email', 'employee referral email', 'referred by', 'referrer name', 'referral name', 'employee referral', 'referrer']),
  E('DEMOGRAPHIC', 'Demographic (never auto-filled)', ['veteran status', 'disability', 'race', 'ethnicity', 'sexual orientation', 'protected veteran', 'hispanic', 'lgbtq', 'caste', 'religion', 'marital status']),
  E('CONSENT', 'Consent / declaration', ['i agree', 'i certify', 'i acknowledge', 'i consent', 'i declare', 'terms and conditions', 'privacy policy', 'i confirm', 'i understand', 'accurate and complete', 'i have read', 'certify that', 'agree to', 'consent to', 'data processing', 'job alerts', 'talent community', 'future opportunities'])
];
export const BY_KEY = new Map(TAXONOMY.map((e) => [e.key, e]));
export const ALL_KEYS = TAXONOMY.map((e) => e.key);

// Never touch these, whatever the label says (privacy rule).
export const BLOCKED_FIELD = /pass(word|code)?\b|\bcard\b|cvv|cvc|credit|iban|\bssn\b|social.?security|aadhaar|aadhar|\bpan.?(no|number|card)|passport|bank.?account|routing.?number|otp|one.?time/i;

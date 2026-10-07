// Google for Jobs: builds the JobPosting JSON-LD for ONE job page (never used on list pages).
// Spec: https://developers.google.com/search/docs/appearance/structured-data/job-posting
import type { Post } from './posts';
import { plain } from './format';
import { orgFromTitle } from './server/import/build';

/** Hiring body for the schema: the post's own field, else the board named in the title ('' = no JobPosting). */
export const orgOf = (d: Post['data']) => d.org || orgFromTitle(d.title);

const esc = (s: string) => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Post content → simple HTML Google accepts (<p>, <h3>, <ul>, <li>). */
function descriptionHtml(d: Post['data']) {
  const out: string[] = [];
  if (d.shortDesc) out.push(`<p>${esc(d.shortDesc)}</p>`);
  for (const b of d.blocks) {
    if (b.title) out.push(`<h3>${esc(b.title)}</h3>`);
    if (b.type === 'text' || b.type === 'notice') out.push(...b.body.split(/\n{2,}/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`));
    if (b.type === 'list' || b.type === 'steps') out.push(`<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`);
    if (b.type === 'table') {
      const rows = b.rows.filter((r) => r.some(Boolean)).map((r) => r.map((c) => c.replace(/^#/, '')).filter(Boolean).map(esc).join(': '));
      if (rows.length) out.push(`<ul>${rows.map((r) => `<li>${r}</li>`).join('')}</ul>`);
    }
  }
  return out.join('') || `<p>${esc(d.title)}</p>`;
}

/* ---------------------------------------------------------------------------------------------------
 * Where the job is and what it pays — ONLY facts the post itself states (Google removes job posts with
 * made-up details). Order: the admin's own fields → the post's "Job Location" / "Pay Scale" rows → the
 * recruiting board's state (UPSSSC = Uttar Pradesh). Nothing found = the field is left out.
 * ------------------------------------------------------------------------------------------------- */

type Blocks = Post['data']['blocks'];

// [state, words (any case), board codes (exact case)]
const STATES: [string, RegExp, RegExp?][] = [
  ['Uttar Pradesh', /uttar pradesh|lucknow|prayagraj|allahabad high court/i, /\b(UP|UPSSSC|UPPSC|UPESSC|UPPRPB|UPPBPB|UPSESSB|UPSRTC|UPTET|UPPCL|UPRVUNL|UPSDM)\b/],
  ['Madhya Pradesh', /madhya pradesh|bhopal|indore|jabalpur|gwalior/i, /\b(MP|MPESB|MPPSC|MPPEB|MPPGCL|MPHC)\b/],
  ['Bihar', /bihar|patna/i, /\b(BPSC|BSSC|CSBC|BPSSC|BTSC|BCECEB|BSPHCL|BSEB)\b/],
  ['Rajasthan', /rajasthan|jaipur|jodhpur/i, /\b(RSSB|RSMSSB|RPSC|RVUNL|RSMML)\b/],
  ['Haryana', /haryana|gurugram|gurgaon|faridabad/i, /\b(HSSC|HPSC|HTET|HKRN|HVPNL|DHBVN|UHBVN)\b/],
  ['Himachal Pradesh', /himachal|shimla/i, /\b(HP|HPPSC|HPRCA|HPSSC)\b/],
  ['Uttarakhand', /uttarakhand|dehradun|nainital/i, /\b(UK|UKSSSC|UKPSC|UKMSSB)\b/],
  ['Jharkhand', /jharkhand|ranchi/i, /\b(JSSC|JPSC|JBVNL)\b/],
  ['Chhattisgarh', /chhattisgarh|raipur/i, /\b(CG|CGPSC|CSPDCL)\b/],
  ['Odisha', /odisha|orissa|bhubaneswar|cuttack/i, /\b(OSSC|OPSC|OSSSC|OSSTET|OTET)\b/],
  ['West Bengal', /west bengal|kolkata|calcutta/i, /\b(WB|WBPSC|WBSSC|WBPRB|WBSEDCL)\b/],
  ['Gujarat', /gujarat|ahmedabad|gandhinagar|surat|vadodara/i, /\b(GPSC|GSSSB|GSRTC|OJAS|GUVNL|GSECL|GPSSB)\b/],
  ['Maharashtra', /maharashtra|mumbai|pune|nagpur|bombay high court/i, /\b(MPSC|MSRTC|MSEDCL|MAHAGENCO|MAHATRANSCO)\b/],
  ['Tamil Nadu', /tamil ?nadu|chennai|madras high court/i, /\b(TN|TNPSC|TNUSRB|TANGEDCO)\b/],
  ['Karnataka', /karnataka|bengaluru|bangalore|mysuru|mysore/i, /\b(KPSC|KEA|BESCOM|KPTCL)\b/],
  ['Kerala', /kerala|thiruvananthapuram|kochi/i, /\b(KSEB)\b/],
  ['Telangana', /telangana|hyderabad/i, /\b(TS|TSPSC|TGPSC|TSLPRB|TGLPRB)\b/],
  ['Andhra Pradesh', /andhra|amaravati|vijayawada|visakhapatnam/i, /\b(AP|APPSC|APSLPRB|APTET|APDSC|APSRTC)\b/],
  ['Punjab', /punjab/i, /\b(PSSSB|PPSC|PSPCL|PSTCL)\b/],
  ['Assam', /assam|guwahati|gauhati/i, /\b(ADRE|SEBA)\b/],
  ['Delhi', /\bdelhi\b|supreme court/i, /\b(DSSSB|DSEU|DMRC|NDMC|DDA|DJB)\b/],
  ['Jammu and Kashmir', /jammu|kashmir|srinagar/i, /\b(JKSSB|JKPSC|J&K)\b/],
  ['Goa', /\bgoa\b/i], ['Manipur', /manipur|imphal/i], ['Meghalaya', /meghalaya|shillong/i], ['Mizoram', /mizoram|aizawl/i],
  ['Nagaland', /nagaland|kohima/i], ['Sikkim', /sikkim|gangtok/i], ['Tripura', /tripura|agartala/i, /\b(TPSC)\b/],
  ['Arunachal Pradesh', /arunachal|itanagar/i, /\b(APPSCB|APSSB)\b/], ['Chandigarh', /chandigarh/i],
  ['Puducherry', /puducherry|pondicherry/i], ['Ladakh', /ladakh/i], ['Andaman and Nicobar Islands', /andaman|nicobar|port blair/i],
  ['Lakshadweep', /lakshadweep/i], ['Dadra and Nagar Haveli and Daman and Diu', /dadra|daman|\bdiu\b/i],
];
// Named after a state but hiring all over India
const NATIONWIDE = /all india|pan india|across india|anywhere in india|throughout india|punjab (national|& sind|and sind) bank|bank of maharashtra|assam rifles|regiment|karnataka bank|tamilnad mercantile/i;

/** The one state a text names — '' when none or more than one (unclear → say nothing). */
function stateIn(text: string) {
  if (NATIONWIDE.test(text)) return '';
  const hits = STATES.filter(([, words, codes]) => words.test(text) || !!codes?.test(text)).map(([s]) => s);
  return hits.length === 1 ? hits[0] : '';
}

// Districts / cities a title may name (UP in full — most posts are UP). Names used in two states
// (Hamirpur, Pratapgarh, Balrampur, Aurangabad, Bilaspur) are left out on purpose.
const CITIES: Record<string, string> = {
  'Uttar Pradesh': 'Agra,Aligarh,Ambedkar Nagar,Amethi,Amroha,Auraiya,Ayodhya,Azamgarh,Baghpat,Bahraich,Ballia,Banda,Barabanki,Bareilly,Basti,Bhadohi,Bijnor,Budaun,Bulandshahr,Chandauli,Chitrakoot,Deoria,Etah,Etawah,Farrukhabad,Fatehpur,Firozabad,Gautam Buddh Nagar,Ghaziabad,Ghazipur,Gonda,Gorakhpur,Hapur,Hardoi,Hathras,Jalaun,Jaunpur,Jhansi,Kannauj,Kanpur Dehat,Kanpur,Kasganj,Kaushambi,Kushinagar,Lakhimpur Kheri,Lalitpur,Lucknow,Maharajganj,Mahoba,Mainpuri,Mathura,Mau,Meerut,Mirzapur,Moradabad,Muzaffarnagar,Pilibhit,Prayagraj,Raebareli,Rampur,Saharanpur,Sambhal,Sant Kabir Nagar,Shahjahanpur,Shamli,Shravasti,Siddharthnagar,Sitapur,Sonbhadra,Sultanpur,Unnao,Varanasi,Greater Noida,Noida',
  Bihar: 'Patna,Gaya,Bhagalpur,Muzaffarpur,Darbhanga,Purnia', 'Madhya Pradesh': 'Bhopal,Indore,Jabalpur,Gwalior,Ujjain,Sagar,Rewa',
  Rajasthan: 'Jaipur,Jodhpur,Udaipur,Kota,Ajmer,Bikaner', Haryana: 'Gurugram,Faridabad,Panipat,Hisar,Rohtak,Karnal,Ambala',
  'Himachal Pradesh': 'Shimla,Mandi,Sirmaur,Kangra,Solan,Kullu', Uttarakhand: 'Dehradun,Haridwar,Nainital,Haldwani,Roorkee',
  Jharkhand: 'Ranchi,Jamshedpur,Dhanbad,Bokaro', Chhattisgarh: 'Raipur,Durg,Bhilai', Odisha: 'Bhubaneswar,Cuttack,Rourkela,Kendrapara,Puri',
  'West Bengal': 'Kolkata,Howrah,Durgapur,Siliguri,Kharagpur', Gujarat: 'Ahmedabad,Surat,Vadodara,Rajkot,Gandhinagar',
  Maharashtra: 'Mumbai,Pune,Nagpur,Nashik,Thane', 'Tamil Nadu': 'Chennai,Coimbatore,Madurai,Tiruchirappalli',
  Karnataka: 'Bengaluru,Bangalore,Mysuru,Mangaluru,Hubballi', Kerala: 'Thiruvananthapuram,Kochi,Kozhikode,Thrissur',
  Telangana: 'Hyderabad,Warangal', 'Andhra Pradesh': 'Visakhapatnam,Vijayawada,Tirupati,Guntur',
  Punjab: 'Ludhiana,Amritsar,Jalandhar,Patiala,Mohali,Bathinda', Assam: 'Guwahati,Dibrugarh,Silchar,Jorhat',
  Delhi: 'New Delhi,Delhi', 'Jammu and Kashmir': 'Srinagar,Jammu', Chandigarh: 'Chandigarh',
};
const CITY_LIST = Object.entries(CITIES).flatMap(([state, names]) => names.split(',').map((c) => ({ c, state, re: new RegExp(`\\b${c}\\b`, 'i') })));
const SAME = { Bangalore: 'Bengaluru' } as Record<string, string>;
// High Court posts: the court's principal seat
const HC_SEAT: Record<string, string> = {
  'Uttar Pradesh': 'Prayagraj', 'Madhya Pradesh': 'Jabalpur', Rajasthan: 'Jodhpur', Bihar: 'Patna', Gujarat: 'Ahmedabad', 'Himachal Pradesh': 'Shimla',
  Uttarakhand: 'Nainital', Jharkhand: 'Ranchi', Odisha: 'Cuttack', 'West Bengal': 'Kolkata', Maharashtra: 'Mumbai', 'Tamil Nadu': 'Chennai',
  Karnataka: 'Bengaluru', Kerala: 'Kochi', Telangana: 'Hyderabad', 'Andhra Pradesh': 'Amaravati', Assam: 'Guwahati', Delhi: 'New Delhi',
  Tripura: 'Agartala', Meghalaya: 'Shillong', Manipur: 'Imphal', Sikkim: 'Gangtok',
};

/** City named in the title (must agree with the state, if one is known). */
function cityIn(text: string, region: string) {
  if (NATIONWIDE.test(text)) return null;
  if (/supreme court/i.test(text)) return { city: 'New Delhi', state: 'Delhi' };
  if (region && /high court/i.test(text) && !/district|civil|family court/i.test(text) && HC_SEAT[region]) return { city: HC_SEAT[region], state: region };
  const hit = CITY_LIST.find((x) => (!region || x.state === region) && x.re.test(text));
  return hit ? { city: SAME[hit.c] || hit.c, state: hit.state } : null;
}

/** Table rows whose first cell names the fact ("Job Location", "Pay Scale" …) → the rest of the row. */
const rowsAbout = (blocks: Blocks, label: RegExp) =>
  blocks.flatMap((b) => (b.type === 'table' ? b.rows : []))
    .filter((r) => r[0] && !r[0].startsWith('#') && label.test(r[0]))
    .map((r) => r.slice(1).join(' ').trim())
    .filter(Boolean);

const LOCATION = /^\s*(job|posting|work)\s*location|place of posting|job place/i;

function placeOf(d: Post['data']) {
  const j = d.job ?? ({} as NonNullable<typeof d.job>);
  if (j.state || j.city) return { region: j.state, city: j.city };
  const row = rowsAbout(d.blocks, LOCATION)[0] || '';
  if (row) {
    if (NATIONWIDE.test(row)) return { region: '', city: '' };
    const region = stateIn(row);
    if (region) {
      // "Budaun UP" → Budaun: what is left once the state is taken out, if it looks like a place name
      const [, words, codes] = STATES.find(([s]) => s === region)!;
      const rest = row.replace(new RegExp(words.source, 'gi'), ' ').replace(codes ? new RegExp(codes.source, 'g') : /$^/, ' ')
        .replace(/[(),.\-–/|&]+/g, ' ').replace(/\s+/g, ' ').trim();
      const city = /^[A-Za-z]+( [A-Za-z]+){0,2}$/.test(rest) && !/various|district|state|all|post|wise|as per|india|zone|region|division/i.test(rest) ? rest : '';
      return { region, city: city || cityIn(d.title, region)?.city || '' };
    }
  }
  const region = stateIn(`${d.org} ${d.title}`);
  // city from the title only — an org name often carries its head-office city ("…, Rajasthan, Jaipur")
  const c = cityIn(d.title, region);
  return { region: region || c?.state || '', city: c?.city || '' };
}

// 7th CPC (central) Pay Matrix — first and last cell of each level, ₹ per month
const PAY_LEVEL: Record<string, [number, number]> = {
  1: [18000, 56900], 2: [19900, 63200], 3: [21700, 69100], 4: [25500, 81100], 5: [29200, 92300], 6: [35400, 112400],
  7: [44900, 142400], 8: [47600, 151100], 9: [53100, 167800], 10: [56100, 177500], 11: [67700, 208700], 12: [78800, 209200],
  13: [123100, 215900], '13A': [131100, 216600], 14: [144200, 218200], 15: [182200, 224100], 16: [205400, 224400], 17: [225000, 225000], 18: [250000, 250000],
};
const PAY = /salary|pay\s*scale|pay\s*level|pay\s*matrix|pay\s*band|stipend|emolument|remuneration|honorarium|consolidated pay/i;
const MIN_PAY = { HOUR: 50, DAY: 100, WEEK: 500, MONTH: 1000, YEAR: 10000 } as const;

/** Every bit of the post that talks about pay: "Pay Scale" rows, "Pay Level" columns, "Salary: …" lines. */
function payTexts(blocks: Blocks) {
  const out = rowsAbout(blocks, PAY);
  for (const b of blocks) {
    if (b.type === 'table') {
      const head = b.rows.find((r) => r[0]?.startsWith('#'));
      const col = head ? head.findIndex((c, i) => i > 0 && PAY.test(c)) : -1;
      if (col > 0) out.push(...b.rows.filter((r) => r !== head && !r[0]?.startsWith('#')).map((r) => r[col] || '').filter(Boolean));
    }
    const lines = b.type === 'text' || b.type === 'notice' ? b.body.split('\n') : b.type === 'list' ? b.items : [];
    for (const l of lines) {
      const m = l.replace(/\*\*/g, '').match(/^\s*[•\-–]?\s*(salary|pay\s*scale|pay\s*level|stipend|remuneration|emoluments?)\b[^:]{0,20}:\s*(.+)$/i);
      if (m) out.push(m[2]);
    }
  }
  return out;
}

function salaryOf(d: Post['data'], region: string) {
  const j = d.job ?? ({} as NonNullable<typeof d.job>);
  if (j.salaryMin) return { min: j.salaryMin, max: j.salaryMax && j.salaryMax > j.salaryMin ? j.salaryMax : 0, unit: j.salaryUnit || 'MONTH' };
  const texts = payTexts(d.blocks);
  if (!texts.length) return null;
  const all = texts.join(' ; ');
  const unit = /per\s*annum|p\.\s?a\.|\bannum\b|yearly|per\s*year|\blpa\b|\bctc\b/i.test(all) ? 'YEAR'
    : /per\s*day|daily|\/\s*day/i.test(all) ? 'DAY' : /per\s*hour|hourly/i.test(all) ? 'HOUR' : 'MONTH';
  // ₹ amounts: "₹25,500–81,100", "19,900/- to 63,200/-", "1,12,400", "Rs. 7410" — never years (2026) or level numbers
  const nums: number[] = [];
  for (const m of all.matchAll(/(₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d{3,7})(\s*\/-)?/gi)) {
    const n = Number(m[2].replace(/,/g, ''));
    const money = !!m[1] || !!m[3] || m[2].includes(',');
    if (money || (n >= 5000 && (n < 1990 || n > 2099))) nums.push(n);
  }
  const ok = (min: number, max: number) => min >= MIN_PAY[unit] && max <= (unit === 'MONTH' ? 300000 : 10000000);
  if (nums.length) {
    const min = Math.min(...nums), max = Math.max(...nums);
    return ok(min, max) ? { min, max: max > min ? max : 0, unit } : null;
  }
  // Only "Level-7" given: the central 7th CPC matrix — states pay their own amounts, so only for central jobs
  if (unit !== 'MONTH' || (region && !/\bcpc\b|central/i.test(all))) return null;
  const levels = [...all.matchAll(/level\s*[-–:]?\s*(13a|\d{1,2})\b/gi)].map((m) => PAY_LEVEL[m[1].toUpperCase()]).filter(Boolean);
  if (!levels.length) return null;
  const min = Math.min(...levels.map((l) => l[0])), max = Math.max(...levels.map((l) => l[1]));
  return { min, max: max > min ? max : 0, unit };
}

export function jobPosting(post: Post, site: string) {
  const d = post.data;
  const org = orgOf(d);
  const j = d.job ?? ({} as NonNullable<typeof d.job>);
  const abs = (u: string) => (u && u.startsWith('/') ? site + u : u);
  const openings = parseInt(d.vacancy.replace(/\D/g, '')) || undefined;
  const place = placeOf(d);
  const pay = salaryOf(d, place.region);

  return {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: d.title.replace(/\s*(online form|notification|apply online|recruitment)\s*\d{4}.*$/i, '').trim() || d.title,
    description: descriptionHtml(d),
    datePosted: d.publishDate,
    ...(d.expiryDate && { validThrough: `${d.expiryDate}T23:59:59+05:30` }),
    employmentType: j.employmentType || 'FULL_TIME',
    hiringOrganization: {
      '@type': 'Organization',
      name: org,
      ...(j.orgUrl && { sameAs: j.orgUrl }),
      ...(j.orgLogo && { logo: abs(j.orgLogo) }),
    },
    // Govt jobs are on-site. No state found = All-India recruitment → country only ("All India" is not a region).
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        ...(j.street && { streetAddress: j.street }),
        ...(place.city && { addressLocality: place.city }),
        ...(place.region && { addressRegion: place.region }),
        ...(j.pin && { postalCode: j.pin }),
        addressCountry: 'IN',
      },
    },
    ...(pay && {
      baseSalary: {
        '@type': 'MonetaryAmount',
        currency: 'INR',
        value: {
          '@type': 'QuantitativeValue',
          ...(pay.max ? { minValue: pay.min, maxValue: pay.max } : { value: pay.min }),
          unitText: pay.unit,
        },
      },
    }),
    // Candidates apply on the official portal, not on our site — claiming true would violate Google's policy
    directApply: false,
    ...(openings && { totalJobOpenings: openings }),
    identifier: { '@type': 'PropertyValue', name: org, value: post.id },
  };
}

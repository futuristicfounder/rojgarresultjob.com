// Free tools hosted on our sister site 108pdf.com, grouped by what form-fillers need.
export const TOOLS_SITE = 'https://108pdf.com';

export interface ToolGroup {
  title: string;
  emoji: string;
  note: string;
  tools: { label: string; path: string; hint?: string }[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    title: 'Exam Photo Resize',
    emoji: '📸',
    note: 'Exact size & KB each exam portal accepts.',
    tools: [
      { label: 'SSC Photo', path: '/ssc-photo-resize' },
      { label: 'UPSC Photo', path: '/upsc-photo-resize' },
      { label: 'IBPS Photo', path: '/ibps-photo-resize' },
      { label: 'SBI Photo', path: '/sbi-photo-resize' },
      { label: 'NEET Photo', path: '/neet-photo-resize' },
      { label: 'JEE Main Photo', path: '/jee-main-photo-resize' },
      { label: 'CUET Photo', path: '/cuet-photo-resize' },
      { label: 'Passport Size Photo', path: '/passport-size-photo' },
    ],
  },
  {
    title: 'Signature & Thumb',
    emoji: '✍️',
    note: 'Fix “signature size invalid” errors in seconds.',
    tools: [
      { label: 'SSC Signature', path: '/ssc-signature-resize' },
      { label: 'UPSC Signature', path: '/upsc-signature-resize' },
      { label: 'IBPS Signature', path: '/ibps-signature-resize' },
      { label: 'SBI Signature', path: '/sbi-signature-resize' },
      { label: 'IBPS Thumb Impression', path: '/ibps-thumb-impression-resize' },
      { label: 'Merge Photo + Signature', path: '/merge-photo-and-signature' },
      { label: 'Add Name & Date on Photo', path: '/add-name-and-date-on-photo' },
    ],
  },
  {
    title: 'Compress to Exact KB',
    emoji: '🗜️',
    note: 'Portal says “max 50 KB”? Done.',
    tools: [
      { label: 'Image to 20 KB', path: '/compress-image-to-20kb' },
      { label: 'Image 20–50 KB', path: '/compress-image-20kb-to-50kb' },
      { label: 'Image to 50 KB', path: '/compress-image-to-50kb' },
      { label: 'Image to 100 KB', path: '/compress-image-to-100kb' },
      { label: 'Increase Image KB', path: '/increase-image-size-in-kb' },
      { label: 'PDF to 100 KB', path: '/compress-pdf-to-100kb' },
      { label: 'PDF to 200 KB', path: '/compress-pdf-to-200kb' },
      { label: 'PDF to 500 KB', path: '/compress-pdf-to-500kb' },
    ],
  },
  {
    title: 'PDF Tools',
    emoji: '📄',
    note: 'Certificates, marksheets & documents.',
    tools: [
      { label: 'JPG to PDF', path: '/jpg-to-pdf' },
      { label: 'JPG to PDF under 200 KB', path: '/jpg-to-pdf-under-200kb' },
      { label: 'Merge PDF', path: '/merge-pdf' },
      { label: 'Compress PDF', path: '/compress-pdf' },
      { label: 'PDF to JPG', path: '/pdf-to-jpg' },
      { label: 'Delete PDF Pages', path: '/delete-pdf-pages' },
      { label: 'Crop Image', path: '/crop-image' },
      { label: 'HEIC (iPhone) to JPG', path: '/heic-to-jpg' },
    ],
  },
];

export const toolUrl = (path: string) =>
  `${TOOLS_SITE}${path}?utm_source=rojgarresultjob&utm_medium=referral&utm_campaign=tools`;

// Exam-specific photo / signature tools — fixed list shown on the homepage (not admin-managed).
export const EXAM_TOOLS: { exam: string; mark: string; links: { label: string; path: string }[] }[] = [
  { exam: 'SSC', mark: '🏛️', links: [{ label: 'Photo', path: '/ssc-photo-resize' }, { label: 'Signature', path: '/ssc-signature-resize' }] },
  { exam: 'UPSC', mark: '⚖️', links: [{ label: 'Photo', path: '/upsc-photo-resize' }, { label: 'Signature', path: '/upsc-signature-resize' }] },
  { exam: 'IBPS', mark: '🏦', links: [{ label: 'Photo', path: '/ibps-photo-resize' }, { label: 'Signature', path: '/ibps-signature-resize' }, { label: 'Thumb', path: '/ibps-thumb-impression-resize' }] },
  { exam: 'SBI', mark: '💳', links: [{ label: 'Photo', path: '/sbi-photo-resize' }, { label: 'Signature', path: '/sbi-signature-resize' }] },
  { exam: 'NEET', mark: '🩺', links: [{ label: 'Photo', path: '/neet-photo-resize' }, { label: 'Postcard', path: '/neet-postcard-photo-resize' }, { label: 'Signature', path: '/neet-signature-resize' }] },
  { exam: 'JEE Main', mark: '⚛️', links: [{ label: 'Photo', path: '/jee-main-photo-resize' }, { label: 'Signature', path: '/jee-main-signature-resize' }] },
  { exam: 'CUET', mark: '🎓', links: [{ label: 'Photo', path: '/cuet-photo-resize' }, { label: 'Signature', path: '/cuet-signature-resize' }] },
  { exam: 'Kerala PSC', mark: '🌴', links: [{ label: 'Photo', path: '/kerala-psc-photo-resize' }, { label: 'Signature', path: '/kerala-psc-signature-resize' }] },
  { exam: 'PAN Card', mark: '🪪', links: [{ label: 'Photo', path: '/pan-card-photo-resize' }, { label: 'Signature', path: '/pan-card-signature-resize' }] },
  { exam: 'Any Form', mark: '📝', links: [{ label: 'Photo + Sign', path: '/merge-photo-and-signature' }, { label: 'Name & Date', path: '/add-name-and-date-on-photo' }, { label: 'Signature 6×2 cm', path: '/resize-signature-6x2-cm' }] },
];

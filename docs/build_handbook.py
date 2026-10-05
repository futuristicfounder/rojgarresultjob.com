# Builds docs/Rojgar-Result-Job-Handbook.pdf — the team handbook (features, admin guide, daily work, CEO duties).
# Run:  python docs/build_handbook.py      (needs: pip install reportlab)
# Update the text below whenever a feature is added or changed, then run again.
import os
from datetime import date
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.enums import TA_JUSTIFY, TA_CENTER, TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, PageBreak, Table,
                                TableStyle, KeepTogether, NextPageTemplate, CondPageBreak)
from reportlab.platypus.tableofcontents import TableOfContents

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'Rojgar-Result-Job-Handbook.pdf')
BOOK = 'Rojgar Result Job  |  Team Handbook'
EDITION = 'Edition 1  |  October 2026'
LIVE = 'rojgarresultjob.futuristicfounder.workers.dev'

PW, PH = A4
M = 20 * mm
W = PW - 2 * M

INK = colors.HexColor('#111111')
GRAY = colors.HexColor('#555555')
LINE = colors.HexColor('#cfcfcf')
MAROON = colors.HexColor('#7a2e3a')
KIND = {  # callout boxes: (background, bar colour, label)
    'tip': (colors.HexColor('#eef7ee'), colors.HexColor('#2e7d32'), 'TIP'),
    'warn': (colors.HexColor('#fdecec'), colors.HexColor('#b71c1c'), 'WARNING'),
    'ex': (colors.HexColor('#eaf2fb'), colors.HexColor('#1565c0'), 'EXAMPLE'),
    'note': (colors.HexColor('#f3f3f3'), colors.HexColor('#555555'), 'NOTE'),
    'rule': (colors.HexColor('#fff7dc'), colors.HexColor('#a66f00'), 'GOLDEN RULE'),
}

# ---------- styles (Times family only) ----------
def st(name, **kw):
    base = dict(fontName='Times-Roman', fontSize=11.5, leading=16, textColor=INK, alignment=TA_JUSTIFY, spaceAfter=6)
    base.update(kw)
    return ParagraphStyle(name, **base)

sBody = st('Body')
sPart = st('Part', fontName='Times-Bold', fontSize=13, leading=16, textColor=MAROON, alignment=TA_LEFT, spaceAfter=2)
sH1 = st('H1', fontName='Times-Bold', fontSize=24, leading=29, alignment=TA_LEFT, spaceAfter=14)
sH2 = st('H2', fontName='Times-Bold', fontSize=15.5, leading=20, alignment=TA_LEFT, spaceBefore=12, spaceAfter=6)
sH3 = st('H3', fontName='Times-BoldItalic', fontSize=12.5, leading=16, alignment=TA_LEFT, spaceBefore=8, spaceAfter=3)
sBul = st('Bul', leftIndent=16, bulletIndent=4, spaceAfter=3)
sBox = st('Box', fontSize=11, leading=15, spaceAfter=3, alignment=TA_LEFT)
sBoxT = st('BoxT', fontName='Times-Bold', fontSize=10, leading=13, spaceAfter=3, alignment=TA_LEFT)
sCell = st('Cell', fontSize=10.5, leading=13.5, spaceAfter=0, alignment=TA_LEFT)
sHead = st('Head', fontName='Times-Bold', fontSize=10.5, leading=13.5, spaceAfter=0, textColor=colors.white, alignment=TA_LEFT)
sToc1 = st('Toc1', fontName='Times-Bold', fontSize=12, leading=18, alignment=TA_LEFT, spaceAfter=0)
sToc2 = st('Toc2', fontSize=11, leading=15, leftIndent=18, alignment=TA_LEFT, spaceAfter=0)
sSmall = st('Small', fontSize=9.5, leading=12, textColor=GRAY, alignment=TA_LEFT)

# ---------- text clean-up: the built-in Times font only has Western (cp1252) letters ----------
SUB = {'→': '&#187;', '₹': 'Rs. ', '✓': '', '≠': 'is not', '≤': 'up to', '−': '-'}
def fix(t):
    for a, b in SUB.items():
        t = t.replace(a, b)
    try:
        t.encode('cp1252')
    except UnicodeEncodeError as e:
        raise SystemExit(f'Character not in Times font: {t[e.start:e.end]!r} in: {t[:80]}')
    return t

S = []
_n = [0]
def _key():
    _n[0] += 1
    return f'k{_n[0]}'

def part(no, title, intro=None):
    S.append(PageBreak())
    S.append(Paragraph(fix(f'PART {no}'), sPart))
    p = Paragraph(fix(title), sH1); p._bk = (_key(), 0); p._toc = f'Part {no}:  {title}'; S.append(p)
    if intro: P(intro)

def H2(t):
    S.append(CondPageBreak(60 * mm))
    p = Paragraph(fix(t), sH2); p._bk = (_key(), 1); S.append(p)

def H3(t):
    S.append(CondPageBreak(30 * mm))
    S.append(Paragraph(fix(t), sH3))

def P(t): S.append(Paragraph(fix(t), sBody))
def B(*items):
    for i in items: S.append(Paragraph(fix(i), sBul, bulletText='•'))
def N(*items):
    for k, i in enumerate(items, 1): S.append(Paragraph(fix(i), sBul, bulletText=f'{k}.'))
def gap(h=6): S.append(Spacer(1, h))

def box(kind, *lines, title=None):
    bg, bar, label = KIND[kind]
    cell = [Paragraph(fix(title or label), ParagraphStyle('bt', parent=sBoxT, textColor=bar))]
    for l in lines:
        if isinstance(l, tuple):  # ('n', [...]) numbered or ('b', [...]) bullets inside the box
            for k, i in enumerate(l[1], 1):
                cell.append(Paragraph(fix(i), ParagraphStyle('bb', parent=sBox, leftIndent=14, bulletIndent=2), bulletText=f'{k}.' if l[0] == 'n' else '•'))
        else:
            cell.append(Paragraph(fix(l), sBox))
    t = Table([[cell]], colWidths=[W])
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), bg), ('LINEBEFORE', (0, 0), (0, -1), 3, bar),
                           ('LEFTPADDING', (0, 0), (-1, -1), 10), ('RIGHTPADDING', (0, 0), (-1, -1), 10),
                           ('TOPPADDING', (0, 0), (-1, -1), 7), ('BOTTOMPADDING', (0, 0), (-1, -1), 5)]))
    S.append(Spacer(1, 4)); S.append(t); S.append(Spacer(1, 8))

def T(head, rows, widths=None):
    widths = widths or [1 / len(head)] * len(head)
    data = [[Paragraph(fix(h), sHead) for h in head]] + [[Paragraph(fix(c), sCell) for c in r] for r in rows]
    t = Table(data, colWidths=[W * w for w in widths], repeatRows=1)
    style = [('BACKGROUND', (0, 0), (-1, 0), INK), ('GRID', (0, 0), (-1, -1), 0.5, LINE),
             ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('TOPPADDING', (0, 0), (-1, -1), 4), ('BOTTOMPADDING', (0, 0), (-1, -1), 4)]
    style += [('BACKGROUND', (0, i), (-1, i), colors.HexColor('#f6f6f6')) for i in range(2, len(data), 2)]
    t.setStyle(TableStyle(style))
    S.append(Spacer(1, 4)); S.append(t); S.append(Spacer(1, 10))

# =====================================================================================
#                                     CONTENT
# =====================================================================================

# ---------- How to use this book ----------
S.append(Paragraph('How to Use This Book', sH1))
P('This handbook explains <b>everything</b> about the Rojgar Result Job website: every feature a visitor sees, every '
  'button in the admin panel, the daily routine of the content team, and the duties of the owner (CEO). It is written '
  'for three kinds of readers:')
T(['Reader', 'Read these parts first', 'Why'], [
    ['<b>New trainee / editor</b>', 'Part 1, 3, 4, 5, 8', 'To post jobs, admit cards and results correctly from day one.'],
    ['<b>Owner / CEO</b>', 'All parts, especially Part 7', 'To remember every feature built, run the team and grow the site.'],
    ['<b>Social media person</b>', 'Part 1, 3.12, 4 (Example 7), 5', 'To share every new post on WhatsApp, Telegram and other apps.'],
], [0.27, 0.3, 0.43])
P('Throughout the book you will see coloured boxes:')
box('tip', 'A shortcut or a smart way of doing something.')
box('warn', 'Something that can break the site or cause wrong information. Read carefully.')
box('ex', 'A real example with exact values you can copy.')
box('rule', 'A rule that must never be broken.')
P('Menu paths are written like this: <b>Admin » Posts » New post</b>. It means: open the Admin panel, click <b>Posts</b> '
  'in the left menu, then click <b>New post</b>.')
box('note', f'This edition was written from the actual website code on 5 October 2026. When a new feature is built, '
    'the file <b>docs/build_handbook.py</b> is updated and the PDF is created again, so the book always matches the site.')

S.append(PageBreak())
S.append(Paragraph('Contents', sH1))
toc = TableOfContents()
toc.levelStyles = [sToc1, sToc2]
toc.dotsMinLevel = 0
S.append(toc)

# =====================================================================================
part(1, 'Meet the Website',
     'Rojgar Result Job is a free Sarkari Result portal. It gives Indian job seekers every new government job form, admit '
     'card, result, answer key and syllabus with direct official links, in English, Hindi and Hinglish.')

H2('1.1  What the site does')
B('Publishes updates in <b>5 categories</b>: Latest Jobs, Admit Card, Result, Answer Key and Syllabus.',
  'Shows important dates with live countdowns ("3 days left", "Last day today").',
  'Tells a visitor <b>which jobs they are eligible for</b> (Eligibility Checker) and checks their <b>age</b> for every open form (Age Calculator).',
  'Offers free photo, signature and PDF resize tools (on our sister site 108pdf.com).',
  'Works in <b>three languages</b>, in <b>dark mode</b>, and even <b>offline</b> after a page has been opened once.',
  'Removes old posts by itself, finds new posts by itself, and helps share every post on social media.')

H2('1.2  How the site works (in simple words)')
P('Think of the website like a restaurant:')
T(['Part of the system', 'Restaurant example', 'What it really is'], [
    ['<b>Admin panel</b> (/admin)', 'The kitchen, where food is prepared.', 'The private page where the team writes and edits posts.'],
    ['<b>GitHub</b>', 'The recipe book. Every recipe is written down and never lost.', 'Every post is saved as a small file. Every change is recorded forever (full history, free backup).'],
    ['<b>Cloudflare</b>', 'The serving counter that serves millions of customers.', 'Builds the pages and serves them worldwide, very fast and free.'],
    ['<b>R2 storage</b>', 'The store room.', 'Keeps uploaded PDFs and images, and contact-form messages.'],
    ['<b>Robots (cron)</b>', 'Helpers who clean and restock without being asked.', 'Timers that run every few minutes: import posts, check official sites, clean old posts, send alerts.'],
], [0.25, 0.35, 0.4])
P('<b>What happens when you click Publish:</b>')
N('The admin panel sends all your saved changes to GitHub in one package.',
  'Cloudflare notices the change and <b>rebuilds the whole site</b> (about 1 to 3 minutes).',
  'The new version goes live everywhere. Visitors see the new post.')
box('tip', 'Because the pages are pre-built ("static"), the site is extremely fast and costs <b>Rs. 0 per month</b> on free plans, '
    'even with lakhs of visitors. Only the admin panel, contact form and robots use the server.')

H2('1.3  Important addresses')
T(['What', 'Address', 'Who uses it'], [
    ['Live website', f'https://{LIVE}<br/>(later: https://rojgarresultjob.com)', 'Everyone'],
    ['Admin panel', f'https://{LIVE}/admin', 'Team (password needed)'],
    ['Code and content history', 'github.com/futuristicfounder/rojgarresultjob.com (private)', 'Owner'],
    ['Hosting dashboard', 'dash.cloudflare.com » Workers and Pages » rojgarresultjob', 'Owner'],
    ['Free tools (sister site)', 'https://108pdf.com', 'Visitors'],
    ['RSS feed', '/rss.xml', 'Apps, Google'],
    ['Sitemap for Google', '/sitemap-index.xml and the visitor sitemap page /sitemap', 'Google, visitors'],
], [0.25, 0.5, 0.25])

H2('1.4  The five categories')
P('Every post belongs to exactly one category. The category decides the ready-made template, which date is shown, and '
  'when the post disappears.')
T(['Category', 'Use it for', 'Date shown in lists', 'Set Expiry date to', 'Deleted after expiry'], [
    ['<b>Latest Jobs</b>', 'New recruitment / online form', 'Last Date (with countdown)', 'Last date to apply', '+7 days'],
    ['<b>Admit Card</b>', 'Hall ticket, exam city slip', 'Exam Date', 'Last exam day', '+14 days'],
    ['<b>Result</b>', 'Result, merit list, score card', 'Hidden (used for sorting)', 'About 60 days later, or empty', '+60 days'],
    ['<b>Answer Key</b>', 'Provisional / final answer key', 'Objection Till', 'Last date of objection', '+60 days'],
    ['<b>Syllabus</b>', 'Exam pattern and syllabus', 'Hidden', 'Leave empty (never expires)', 'Never'],
], [0.15, 0.24, 0.2, 0.22, 0.19])
box('note', 'The "deleted after" days can be changed in <b>Admin » Settings » Auto-delete after expiry</b>.')

H2('1.5  Words you will hear every day')
T(['Word', 'Meaning'], [
    ['<b>Post</b>', 'One page on the site, e.g. "SSC CGL Online Form 2026".'],
    ['<b>Draft</b>', 'A post that is saved but hidden from visitors.'],
    ['<b>Publish queue</b>', 'Changes you saved that are waiting. They are NOT live yet.'],
    ['<b>Publish</b>', 'The button that sends everything in the queue live.'],
    ['<b>Build / Rebuild</b>', 'Cloudflare making the new version of the site (1 to 3 minutes).'],
    ['<b>Slug</b>', 'The last part of the page address, e.g. ssc-cgl-online-form-2026.'],
    ['<b>Key date</b>', 'The main date of a post (Last Date, Exam Date, Objection Till...).'],
    ['<b>Expiry date</b>', 'After this date the post is hidden automatically.'],
    ['<b>Retention</b>', 'Extra days after expiry before the post is deleted for ever.'],
    ['<b>Featured</b>', 'A post marked to appear in the big coloured "hot" boxes on the home page.'],
    ['<b>Ticker</b>', 'The moving "Breaking news" line on the home page.'],
    ['<b>Tags</b>', 'Short keywords (ssc, cgl). Posts with the same tags link to each other automatically.'],
    ['<b>SEO</b>', 'Search Engine Optimisation: making Google show our pages higher.'],
    ['<b>FAQ</b>', 'Questions and answers at the bottom of a post. Google can show them in search.'],
    ['<b>Cron / robot</b>', 'An automatic timer job that runs without anyone clicking.'],
], [0.22, 0.78])

# =====================================================================================
part(2, 'Every Feature of the Website (Visitor Side)',
     'This part lists everything a normal visitor can see and use. Knowing these helps you answer visitor questions and '
     'explain the site to others.')

H2('2.1  Header and main menu')
B('<b>Logo and name</b> "Rojgar Result Job" with a blinking red line "Fast and Free Sarkari Result portal". Clicking it opens the home page.',
  '<b>Search</b> button. Shortcut on computer: press <b>Ctrl + K</b> or the <b>/</b> key.',
  '<b>Language switch</b>: EN / Hindi / Hinglish (a small drop-down on phones).',
  '<b>Alerts bell</b>: lets visitors get phone notifications. It appears only after the owner finishes the OneSignal setup (see Part 7).',
  '<b>Sun / Moon</b> button: light mode or dark mode.',
  '<b>Menu</b>: Home, <b>Am I Eligible?</b> (with a red NEW badge), Latest Jobs, Admit Card, Result, Answer Key, Syllabus, <b>Free Tools</b>.')

H2('2.2  Three languages')
T(['Option', 'How it works'], [
    ['<b>English</b>', 'Default language of every page.'],
    ['<b>Hindi</b>', 'Uses Google Translate. The page reloads once and the whole page appears in Hindi.'],
    ['<b>Hinglish</b>', 'Our own friendly Hindi-in-English-letters text, built into the site, switches instantly. Adds a special box '
     '"Bhaiya-Didi ki Baat" on posts that explains fee, age, vacancy and dates in simple Hinglish.'],
], [0.2, 0.8])
P('The choice is remembered on the visitor\'s device. Page titles for Google always stay in English.')

H2('2.3  Home page, from top to bottom')
T(['Section', 'What it shows', 'Who controls it'], [
    ['Alert banner', 'One big highlighted line with a link.', 'Admin » Homepage. If empty: newest open job form automatically.'],
    ['Breaking news ticker', 'Moving line of latest updates.', 'Automatic (newest posts + posts with "Show in ticker" on). Extra items in Admin » Homepage.'],
    ['Join buttons', 'Big Telegram and WhatsApp buttons.', 'Admin » Settings » Social links.'],
    ['Hot link boxes (8)', 'Big coloured buttons for the hottest posts.', 'Your picks first, then Featured posts, then newest posts.'],
    ['Category boxes', 'Result, Admit Card, Answer Key, Latest Jobs, Syllabus lists with "View All".', 'Admin » Homepage (order, title, number of rows, show/hide).'],
    ['Closing Soon', 'Job forms whose last date is in the next 10 days.', 'Automatic.'],
    ['My Saved Jobs', 'Posts the visitor saved with the Save button.', 'The visitor (stored only on their phone).'],
    ['Get alerts card', 'Invitation to join Telegram / WhatsApp.', 'Admin » Settings » Social links.'],
    ['Eligibility banner', '"Which Sarkari jobs can I apply for?" card + floating "Am I eligible?" button.', 'Automatic.'],
    ['Exam photo and signature tools', 'SSC, UPSC, IBPS, SBI, NEET, JEE, CUET, Kerala PSC, PAN and more resize links.', 'Fixed list (changed only in code).'],
    ['Today\'s newest posts', 'The 10 newest posts of all categories.', 'Automatic.'],
], [0.2, 0.42, 0.38])
box('tip', 'Links on the home page never go to dead pages. If a picked post is expired or deleted, it is hidden and the next newest post fills its place automatically.')

H2('2.4  Category pages')
P('Each category (for example <b>/latest-jobs</b>) has a heading, a short introduction and a list of all live posts. Rows show the '
  'key date and a countdown such as "5 days left", "Last day today" (blinking) or "Closed". The right side bar contains: '
  'Search, <b>Today\'s Highlights</b> (10 newest posts), <b>Important Links</b> to all categories, and <b>Follow Us</b> buttons.')

H2('2.5  Post page (one job, result, etc.)')
P('Every post page is built automatically from the template the editor filled in. A visitor sees, in order:')
N('Category chip, the <b>title</b>, and the <b>short description</b>.',
  '<b>Organisation, Vacancy and key date</b> cards (with countdown).',
  'Buttons: <b>Save</b> (adds to My Saved Jobs), <b>Share</b> (phone share menu or copies link), <b>Print</b>, <b>FAQ</b>.',
  '<b>"Am I eligible for this post?"</b> box (job posts only) using the visitor\'s saved details.',
  '<b>Bhaiya-Didi ki Baat</b> box (only in Hinglish mode).',
  'Quick-jump chips to each section ("Important Dates", "Application Fee"...).',
  'All the <b>boxes</b>: tables, steps, lists, notice boxes and link buttons (Apply Online, Download Notification...). The Age Limit table has a '
  'link "Check my age as on [date]" that opens the Age Calculator for that job.',
  'Join-alerts strip, <b>FAQ</b> (click to open answers), banner image, tags, <b>Related posts</b> and a "verify on official site" note.')
P('When a post passes its expiry date, a red note says <b>"This update has expired"</b> with a link to the latest posts, and it disappears from all lists.')

H2('2.6  Am I Eligible? (Govt Job Eligibility Checker)')
P('Address: <b>/govt-job-eligibility-checker</b>. The visitor enters <b>date of birth, highest qualification</b> (10th, ITI/Diploma, 12th, Graduate, Post Graduate), '
  '<b>category</b> (General, OBC, EWS, SC, ST), <b>state</b>, <b>PwD</b> and <b>B.Ed / D.El.Ed</b>. The page then lists every open job form they can apply for.')
box('warn', 'The checker reads the <b>Age Limit</b> and <b>Vacancy Details and Eligibility</b> tables of each job post. If an editor leaves these '
    'empty or writes them unclearly, that job will not be matched correctly. Always fill "Age as on", "Minimum Age" and "Maximum Age".')
P('Details are saved only on the visitor\'s own device, never sent to us.')

H2('2.7  Age Calculator')
P('Address: <b>/age-calculator</b>. The visitor enters only <b>date of birth, category and PwD</b>. The page then checks every open job using that job\'s own '
  '"age as on" date and limits, with relaxation (OBC +3 years, SC/ST +5, PwD +10). A job opened from a post link is pinned at the top.')

H2('2.8  Free Tools page')
P('Address: <b>/tools</b>. Groups of free tools: Exam Photo Resize, Signature and Thumb, Compress to exact KB (20 KB, 50 KB, 100 KB...), and PDF tools '
  '(JPG to PDF, merge, compress, PDF to JPG). Every tool opens on our sister site <b>108pdf.com</b> with tracking tags so we can see visits came from here.')

H2('2.9  Search')
P('Opens a search window. It finds posts as you type, can be filtered by category, works with arrow keys and Enter, and never shows expired posts.')

H2('2.10  Other helpful features')
B('<b>Countdown and auto-hide</b>: expired rows disappear from the visitor\'s screen immediately, even before the nightly clean-up.',
  '<b>Dark mode</b> remembered per device.',
  '<b>Works offline / install as app</b>: pages already opened can be read without internet; a friendly "You are offline" page appears otherwise. On phones, visitors can choose "Add to Home screen".',
  '<b>Phone alerts</b> (push notifications): ready in code, switched on after OneSignal setup.',
  '<b>Smart 404 page</b>: if someone opens a wrong link, the page suggests matching live posts from the words in the link.',
  '<b>Contact Us</b> form: messages arrive in Admin » Messages.',
  '<b>Static pages</b>: About Us, Privacy Policy, Terms and Conditions, Disclaimer, Sitemap.')

H2('2.11  SEO features that work by themselves')
T(['Feature', 'What it does for us'], [
    ['Smart page titles', 'Each category adds a hook to the Google title, e.g. "Apply Online Now", "Download Now", "Check Result Now".'],
    ['FAQ rich results', 'FAQs of every post are sent to Google in a special format, so answers can show directly in search.'],
    ['Google for Jobs', 'Job posts send structured job data (salary, location, organisation) so they can appear in Google\'s job search box.'],
    ['Auto image card', 'Every post gets its own 1200x630 picture. It shows as the preview when the link is shared on WhatsApp, Facebook, X.'],
    ['Related posts', 'Posts with the same tags link to each other (Job » Admit Card » Result » Syllabus).'],
    ['Sitemap, robots.txt, RSS', 'Help Google and apps find every page.'],
    ['Google Indexing API', 'Tells Google about new pages quickly (works after the owner adds the Google key).'],
], [0.25, 0.75])

H2('2.12  Robots that work without anyone')
T(['When', 'What the robot does'], [
    ['Every 5 minutes', 'Sends phone alerts and Telegram auto-posts for posts that just went live (when set up).'],
    ['Every 5 minutes', '<b>Auto import</b>: checks 6 job sites for new posts and copies only facts and official links into our templates. Short posts (result, admit card, answer key) are made on Cloudflare; long posts (job forms, syllabus) are made on GitHub. Everything waiting goes live together, at most every 40 minutes (changeable in the admin).'],
    ['Every 3 hours', '<b>AI watch</b>: checks official websites (UPSC, IBPS, RPSC...) for new notices and makes <b>drafts</b> for a human to check.'],
    ['Every night (00:30 IST)', '<b>Clean-up</b>: deletes posts whose expiry + retention days have passed, plus their uploaded files.'],
], [0.22, 0.78])

# =====================================================================================
part(3, 'Admin Panel Guide',
     'The admin panel is where all work happens. This part explains every screen and button.')

H2('3.1  Logging in and out')
N(f'Open <b>https://{LIVE}/admin</b> in Chrome (computer or phone).',
  'Type the admin password and click <b>Login</b>.',
  'You stay logged in for 7 days on that browser.',
  'To log out: click <b>Logout</b> at the bottom of the left menu.')
box('warn', 'Never write the password in WhatsApp groups, notes on screen, or files on the website. If a team member leaves, the owner must change the password the same day.')

H2('3.2  The admin screen')
B('<b>Left menu</b>: Dashboard, Posts, AI Automation, Homepage, Pages, Media / PDFs, Social Share, Messages, Settings. At the bottom: View website, Dark / Light, Logout. On a phone, open the menu with the three-line icon at top-left.',
  '<b>Publish bar</b> (top): shows "<b>N changes waiting to publish</b>" with a small <b>discard</b> link, and the <b>Publish</b> button. When nothing is waiting it shows "Everything is published" and the last build time.',
  '<b>Red "Publishing problem" banner</b>: appears if the connection to GitHub is broken. Click "check again" after the owner fixes it.')

H2('3.3  The golden rule: Save is not Publish')
box('rule', 'Clicking <b>Save</b> only puts your change in the <b>publish queue</b> inside this browser. Visitors see nothing yet.',
    'Clicking <b>Publish</b> (top bar) sends <b>all</b> queued changes live in one go. The site updates in 1 to 3 minutes.',
    'Before you close the browser, the top bar must say <b>"Everything is published"</b>.')
B('Save many posts, then publish once. One publish = one rebuild, which is faster and cleaner.',
  'The queue lives in <b>this browser only</b>. If you switch computer or clear browser data before publishing, the unpublished changes are lost.',
  'The <b>discard</b> link throws away all unpublished changes. Use it only when you are sure.')

H2('3.4  Dashboard')
B('<b>"What do you want to post today?"</b>: five quick buttons: + New Jobs, + New Admit Card, + New Result, + New Answer Key, + New Syllabus.',
  '<b>Counter cards</b>: Live posts, Drafts, Expired (hidden), Unpublished changes, Build status (success / failure). Click a card to open the Posts list filtered to it.',
  '<b>Expiring in next 5 days</b>: posts that will hide soon. Open one and press <b>+7d</b> if the date was extended.',
  '<b>Recently updated</b>: last 8 edited posts.',
  '<b>Posts per category</b>: a bar for each category.',
  '<b>Auto-cleanup</b>: shows retention days and how many expired posts are waiting for deletion. Button <b>Run cleanup now</b> deletes them immediately.',
  '<b>Visitors and analytics</b>: link to Cloudflare Web Analytics.')

H2('3.5  Posts list')
B('<b>New post</b>: choose a category in the drop-down, then click <b>New post</b>.',
  '<b>Search title</b> box, <b>All categories</b> filter, <b>Any status</b> filter (Live, Draft, Expired, Unpublished).',
  'Small labels under a title: <b>unpublished</b>, <b>AI draft</b>, <b>featured</b>, <b>ticker</b>.',
  'Row buttons: <b>pencil</b> = edit; <b>Copy to...</b> = copy this post into any category; <b>arrow</b> = view live page; <b>bin</b> = delete.',
  '<b>Bulk actions</b>: tick boxes on the left (or the top box to select all), then <b>Publish</b>, <b>Make draft</b>, <b>Extend +7 days</b> or <b>Delete</b>.')
box('note', 'Bulk actions also go into the queue. Click <b>Publish</b> in the top bar afterwards.')

H2('3.6  The post editor, step by step')
P('The top bar of the editor has: <b>Back</b>, an "unsaved" label, <b>Preview</b>, <b>Save draft</b> and <b>Save and queue publish</b>. A yellow '
  '<b>Template guide</b> line under it explains the rules of the chosen category.')
H3('Section 1: Basic details')
T(['Field', 'What to write', 'Example'], [
    ['Category', 'Click the right category chip. Changing it later asks if you want the empty template of the new category.', 'Latest Jobs'],
    ['Title *', 'Full name with year and number of posts.', 'SSC CGL Online Form 2026 for 14582 Post'],
    ['URL slug', 'Made automatically from the title. Change only if needed.', 'ssc-cgl-online-form-2026-for-14582-post'],
    ['Short description', '2 to 3 lines: who released it, how many posts, last date.', '**Staff Selection Commission** has released 14582 vacancies. Apply online till ==09/10/2026==.'],
    ['Organisation', 'Full name of the body.', 'Staff Selection Commission (SSC)'],
    ['Vacancy', 'Total posts. Empty if not relevant.', '14582 Posts'],
    ['Key date', 'Label changes by category (Last Date, Exam Date...). Pick from the calendar. Also fills Expiry date.', '09/10/2026'],
    ['Expiry date', 'When the post hides. <b>+7d</b> button adds 7 days. The hint shows the hide date and delete date.', '09/10/2026'],
    ['Publish date', 'Usually today.', 'Today'],
    ['Banner image', 'Optional picture at the bottom. Use the picture button to choose from Media.', '(optional)'],
    ['Featured', 'Turn on to push the post into the home page hot boxes.', 'On for big exams'],
    ['Show in Breaking ticker', 'Turn on to show in the moving news line.', 'On for big exams'],
], [0.2, 0.47, 0.33])
P('<b>Google for Jobs</b> (Latest Jobs only, optional, click to open): official website, organisation logo link, state (empty = All India), city, '
  'salary from / to (numbers only), salary per month / year / day, and job type (Permanent, Contract, Temporary, Part time, Apprentice). '
  'Filling it helps the job appear in Google\'s job search with a salary badge.')

H3('Section 2: Page boxes')
P('Every category starts with ready boxes, each with a yellow hint telling you what to write. Box types:')
T(['Box type', 'Used for', 'How to edit'], [
    ['Table', 'Important Dates, Fee, Age Limit, Vacancy, Cut-off', 'Type in cells. <b>+ Row</b>, <b>+ Column</b>, <b>- Column</b>. Start a cell with # to make that row a header row.'],
    ['Steps', 'How to Apply, How to Download', 'One short step per line. <b>+ Add line</b>.'],
    ['List', 'Selection Process, Documents, Syllabus topics', 'One item per line.'],
    ['Buttons / Links', 'Apply Online, Download Notification, Official Website', 'Button text + link + style (Main, PDF highlight, Plain, Video). The file button picks an uploaded PDF.'],
    ['Notice box', 'Short Information, status lines', 'A few lines of text in a highlighted box.'],
    ['Text', 'Any extra paragraph', 'Free text.'],
], [0.17, 0.35, 0.48])
P('Each box header has buttons to <b>move up</b>, <b>move down</b>, <b>duplicate</b> and <b>delete</b> the box. At the end, <b>Add a new box</b> offers: '
  'Table (2 columns), Table (multi column), Text paragraph, Notice box, Bullet list, Steps, Buttons / Links.')
box('tip', 'Empty rows and empty boxes are hidden automatically on the live page. You do not need to delete unused rows.')
H3('Formatting codes (work in all text boxes)')
T(['You type', 'Visitor sees'], [
    ['**Last date extended**', '<b>Last date extended</b> (bold)'],
    ['==09/10/2026==', 'highlighted text (yellow marker)'],
    ['!!Last date today!!', 'red text (for urgent warnings)'],
    ['[Official website](https://ssc.gov.in)', 'a clickable link "Official website"'],
    ['Press Enter', 'a new line'],
], [0.45, 0.55])

H3('Section 3: FAQ')
P('Click <b>Add FAQ</b>, write a question and a short answer. Remove with the bin. FAQs show as an accordion and are sent to Google automatically. '
  'Ready questions with hints are already there for each category.')
H3('Section 4: Tags and SEO')
B('<b>Tags</b>: comma separated, small letters: <b>ssc, cgl, graduate</b>. Use the same tags on the Job, Admit Card, Result and Syllabus of one exam so they link to each other.',
  '<b>SEO title</b> (up to 60 letters): leave empty to use the post title.',
  '<b>SEO description</b> (up to 160 letters): leave empty to use the short description.',
  '<b>Hinglish note</b> (Bhaiya-Didi ki Baat): leave empty and it is written automatically from fee, age, vacancy and dates. The grey text shows what it will say.',
  '<b>Google preview</b>: shows how the post will look in Google search.')
H3('Preview and saving')
B('<b>Preview</b> opens a live preview beside the form. Switch between <b>mobile</b> and <b>desktop</b> view.',
  '<b>Save draft</b>: keeps the post hidden.',
  '<b>Save and queue publish</b>: marks it ready; it goes live when you click <b>Publish</b> in the top bar.',
  'If something is wrong (no title, URL already used), a red message tells you before saving.',
  'If you try to leave with unsaved changes, the browser warns you.')

H2('3.7  Copy to category (big time saver)')
P('In the Posts list, use the <b>Copy to...</b> drop-down on any post. A copy opens with every box kept, the category changed, and the category '
  'word in the title swapped (for example "Answer Key" becomes "Result"). A green note shows where it was copied from. Change only what is different, '
  'then save. The copy starts as a draft.')

H2('3.8  AI Automation page')
T(['Card', 'What it does', 'What you do'], [
    ['Daily robot', 'Checks the watched official sites every 3 hours.', 'Keep ON. Turn OFF only if it makes bad drafts.'],
    ['Drafts made today / Last check', 'Shows how busy the robot was.', 'Just look.'],
    ['<b>Auto import</b>', 'Every 5 minutes checks 6 job sites (each can be switched off). Short posts are made on Cloudflare, long posts on GitHub. Shows last check, last published, waiting posts, GitHub status and a log. The publish gap (20 min to 2 hours) sets how often new posts go live.', '<b>Import and publish now</b> runs it immediately. Spot-check new imported posts daily.'],
    ['<b>Make a post from any official link</b>', 'Paste the link of an official notice (web page or PDF). AI reads it and fills the template (up to 1 minute).', 'Check every field against the notice, then save.'],
    ['AI drafts waiting', 'List of drafts the robot made.', 'Click <b>Check and publish</b>, verify, save.'],
    ['Run now', '<b>Check all sites now</b> or <b>Test run</b> (1 sample draft per new site).', 'Use when testing a newly added site.'],
    ['Official sites to watch', 'Name, link, on/off, "Only" categories, and a green/red status line.', '<b>Add site</b> with the official "What\'s New" page.'],
    ['AI settings', 'Which AI to use (Auto, Cloudflare, Gemini, OpenRouter), drafts per run (max 5) and per day (max 40).', 'Owner only.'],
    ['Recent activity', 'Log of drafts, skips and errors.', 'Look for red errors.'],
], [0.22, 0.45, 0.33])
box('rule', 'AI drafts are <b>never</b> published without a human. AI can misread dates and numbers. Always open the official notice and check every date, fee, age and vacancy before saving.')
box('note', 'Websites that need JavaScript to show their notices (for example ssc.gov.in) cannot be watched. For those, use "Make a post from any official link".')

H2('3.9  Homepage manager')
B('<b>Top alert banner</b>: turn on/off, text and link. Leave text and link empty for automatic (newest open job form).',
  '<b>Breaking news ticker</b>: already automatic. Add items only to pin something extra. The small page icon next to the link box lets you pick a post.',
  '<b>Hot link boxes (max 8)</b>: your picks come first; empty slots fill with Featured posts, then newest posts.',
  '<b>Category boxes</b>: choose category, title, number of rows and show/hide; reorder with arrows; <b>Add box</b>. The first 4 boxes form the top row.',
  'Click <b>Save changes</b>, then <b>Publish</b>.')

H2('3.10  Pages (About, Privacy, Terms, Disclaimer)')
P('Click a page card to edit its emoji, title, meta description and sections (heading + text). Add or remove sections, then <b>Save</b>. '
  '<b>New page</b> creates a new text page. Write {domain} and {email} and they are replaced automatically. The Contact Us page has its own form and is not edited here.')

H2('3.11  Media / PDFs')
B('Drag files onto the box or click it to upload: PDF, PNG, JPG, WEBP, up to 15 MB each.',
  'Each file card has <b>Copy link</b>, <b>Open</b> and <b>Delete</b>.',
  'Uploads go live at once (no Publish needed). Deleting a file breaks every link that uses it.',
  'Inside the post editor, the picture / file buttons open the same library to pick or upload.')

H2('3.12  Social Share')
P('Every live post gets ready-made messages for <b>WhatsApp, Telegram, X (Twitter), Facebook and Instagram</b>.')
B('Top: number of live posts not shared yet, and your channel links.',
  '<b>Message settings</b>: extra hashtags, a footer line, click tracking per app (UTM), and <b>Telegram auto-post</b> (channel @username + switch; needs the bot token from the owner).',
  'List: <b>Not shared</b> or <b>All live</b>, filter by category, search.',
  'Open a post card: pick the app, see the <b>image card</b> (Download image / Share image + text), edit the text if needed, then <b>Copy</b>, <b>Open app</b>, <b>Share...</b> or <b>Post to channel now</b> (Telegram).',
  'Ticks show where a post was already shared (remembered in this browser).')
box('tip', 'WhatsApp Channel: tap Copy, open your channel, paste. Instagram does not allow links in posts: post the image card with the caption and keep the site link in bio.')

H2('3.13  Messages')
P('Messages sent from the Contact Us form. Click the email address to reply from your mail app. Delete with the bin when done.')

H2('3.14  Settings')
B('<b>Site</b>: site name, contact email, tagline (used in footer and Google description), Cloudflare Web Analytics token.',
  '<b>Social links</b>: Telegram, WhatsApp (shown as big Join buttons), YouTube, Instagram, Facebook, X (empty = hidden).',
  '<b>Auto-delete after expiry (days)</b>: one number per category. -1 means never delete.',
  'Click <b>Save changes</b>, then <b>Publish</b>.')

# =====================================================================================
part(4, 'Worked Examples (Step by Step)',
     'Follow these examples exactly the first few times. They cover 90% of daily work.')

H2('Example 1: Post a new job form')
box('ex', 'Situation: SSC released the CGL 2026 notification with 14582 posts. Apply from 10/09/2026 to 09/10/2026.')
N('Admin » Dashboard » click <b>+ New Jobs</b>.',
  'Title: <b>SSC CGL Online Form 2026 for 14582 Post</b>. The slug fills itself.',
  'Short description: <b>**Staff Selection Commission** has released 14582 Group B and C vacancies. Apply online till ==09/10/2026==.</b>',
  'Organisation: <b>Staff Selection Commission (SSC)</b>. Vacancy: <b>14582 Posts</b>.',
  'Last Date: pick <b>09/10/2026</b>. Expiry fills itself with the same date.',
  'Open <b>Google for Jobs</b>: Official website https://ssc.gov.in, salary from 25500 to 151100 per Month, Permanent.',
  'Turn on <b>Featured</b> and <b>Show in Breaking ticker</b> (big exam).',
  'Page boxes: fill Short Information, Overview, <b>Important Dates</b> (Application Begin 10/09/2026, Last Date 09/10/2026...), <b>Application Fee</b> (General/OBC Rs. 100/-, SC/ST/Female Nil), '
  '<b>Age Limit</b> (Age as on 01/08/2026, Minimum 18 Years, Maximum 32 Years), Vacancy table, How to Apply steps, Selection Process.',
  'Important Links: Apply Online = official apply page; Download Notification = upload the PDF in Media and pick it; Official Website = https://ssc.gov.in.',
  'FAQ: answer the 4 ready questions.',
  'Tags and SEO: tags <b>ssc, cgl, graduate</b>. Leave SEO title and description empty.',
  'Click <b>Preview</b>, check mobile view, then <b>Save and queue publish</b>.',
  'Click <b>Publish</b> in the top bar. Open the live page after 2 to 3 minutes to check.')

H2('Example 2: The admit card is out for the same exam')
N('Posts » find "SSC CGL Online Form 2026" » <b>Copy to...</b> » <b>Admit Card</b>.',
  'Title becomes "SSC CGL Admit Card 2026..."; correct it to <b>SSC CGL Tier 1 Admit Card 2026</b>.',
  'Exam Date (key date) = first exam day; Expiry date = last exam day.',
  'Fill Admit Card Status, dates, How to Download steps, Documents to Carry; replace the links with the admit card link.',
  'Remove boxes that do not belong (Application Fee, How to Apply) with the bin icon.',
  'Keep the same tags (ssc, cgl) so Job and Admit Card link to each other. Save, then Publish.')

H2('Example 3: Result declared')
P('Same as Example 2 but <b>Copy to... » Result</b>. Fill Result Status, the <b>Cut-off Marks</b> table, How to Check Result, and the result link. '
  'Expiry: about 60 days later, or leave empty.')

H2('Example 4: The last date was extended')
N('Dashboard » <b>Expiring in next 5 days</b> or Posts search » open the post.',
  'Change the Last Date row in Important Dates, the key date, and the expiry date (or press <b>+7d</b>).',
  'In Short Information add: <b>!!Last date extended to 16/10/2026!!</b>',
  'Turn on <b>Show in Breaking ticker</b>. Save and queue publish, then Publish.')

H2('Example 5: Make a post from an official PDF using AI')
N('Copy the link of the official notice PDF.',
  'Admin » AI Automation » <b>Make a post from any official link</b> » paste » choose category (or Auto) » <b>Make draft</b>.',
  'Wait up to 1 minute. The editor opens with a purple "Made by AI" note.',
  'Click <b>Open official notice</b> and check every date, fee, age and vacancy number.',
  'Save and queue publish. The AI note disappears automatically. Publish.')

H2('Example 6: Upload a PDF and add it as a button')
N('In the editor, go to the Important Links box.',
  'On the "Download Notification" row click the <b>file</b> icon.',
  'Drop the PDF in the upload box (max 15 MB). It is selected automatically.',
  'Set style to <b>PDF (highlight)</b>. Save.')

H2('Example 7: Share a new post on WhatsApp and Telegram')
N('Admin » <b>Social Share</b> » list shows "Not shared".',
  'Open the post card » choose <b>WhatsApp</b> » <b>Copy</b> » open the WhatsApp Channel » paste » send.',
  'On a phone you can instead use <b>Share image + text</b> to send the picture card with the message.',
  'Choose <b>Telegram</b> » <b>Post to channel now</b> (if the bot is set up) or Copy and paste.',
  'Repeat for X, Facebook and Instagram. The ticks show what is done.')

H2('Example 8: Make one post very visible on the home page')
N('Open the post » turn on <b>Featured</b> and <b>Show in Breaking ticker</b> » Save.',
  'For the top banner: Admin » Homepage » Top alert banner » Text "<b>SSC CGL 2026 Online Form Started - Apply Now</b>", Link "/latest-jobs/ssc-cgl-online-form-2026-for-14582-post" » Save changes.',
  'Publish. Remember to empty the banner text later so it goes back to automatic.')

H2('Example 9: Fix a mistake in a live post')
P('Posts » search » pencil » correct the field » <b>Save and queue publish</b> » <b>Publish</b>. The fix is live in 2 to 3 minutes.')

H2('Example 10: Delete a wrong post')
P('Posts » bin icon » OK » Publish. If something was deleted by mistake, tell the owner at once: every old version is kept in GitHub history and can be restored.')

H2('Example 11: Update a syllabus for the new year')
P('Do <b>not</b> create a new syllabus post. Open the existing one (for example "SSC CGL Syllabus"), update the year in the title, the exam pattern and topics, and save. '
  'The same address keeps its Google ranking.')

# =====================================================================================
part(5, 'Daily Work Routine',
     'A fixed routine makes sure no important update is missed. Most notices come in the morning; admit cards and results often come in the evening or at night.')

H2('5.1  Editor\'s daily schedule')
T(['Time', 'Task', 'Where', 'Minutes'], [
    ['9:00', 'Morning check: red banner? Build success? Unpublished changes left from yesterday?', 'Dashboard', '5'],
    ['9:05', 'Check auto-import log and AI drafts. Verify and publish good drafts; delete bad ones.', 'AI Automation', '20'],
    ['9:30', 'Scan official sites and news for new forms, admit cards, results, answer keys. Make posts for anything missing.', 'Official sites, Posts', '60'],
    ['10:30', 'Spot-check 3 auto-imported posts against the official notice.', 'Posts', '15'],
    ['11:00', 'Publish the batch. Then share every new post.', 'Top bar, Social Share', '20'],
    ['14:00', 'Second scan. Update extended dates (Expiring in next 5 days).', 'Dashboard, Posts', '45'],
    ['17:00', 'Reply to contact messages; fix errors visitors report.', 'Messages', '15'],
    ['19:00 - 21:00', 'Evening scan (results / admit cards). Publish and share.', 'Posts, Social Share', '45'],
    ['End of day', 'Top bar must say "Everything is published".', 'Top bar', '1'],
], [0.14, 0.52, 0.2, 0.14])

H2('5.2  Checklist before you click Publish')
N('Title has exam name, year and number of posts (for jobs).',
  'Every date is in DD/MM/YYYY and matches the official notice.',
  'Key date and Expiry date are set correctly for the category (see 1.4).',
  'Fee, age limit and vacancy numbers are checked against the notice.',
  'Age Limit table has "Age as on", "Minimum Age" and "Maximum Age" (needed by the eligibility tools).',
  'All links go to <b>official</b> websites (gov.in, nic.in, the board\'s own site) or our own uploaded PDF.',
  'Tags are filled (same tags for the same exam in every category).',
  'At least 3 FAQs answered.',
  'Preview checked on <b>mobile</b>.',
  'No text copied from other websites.')

H2('5.3  House style rules')
T(['Category', 'Title pattern', 'Example'], [
    ['Latest Jobs', '[Exam] Online Form [Year] for [N] Post', 'RRB Group D Online Form 2026 for 32438 Post'],
    ['Admit Card', '[Exam] Admit Card [Year]', 'SSC CGL Tier 1 Admit Card 2026'],
    ['Result', '[Exam] Result [Year]', 'UP Police Constable Result 2026'],
    ['Answer Key', '[Exam] Answer Key [Year]', 'SSC GD Constable Answer Key 2026'],
    ['Syllabus', '[Exam] Syllabus [Year] and Exam Pattern', 'SSC CGL Syllabus 2026 and Exam Pattern'],
], [0.17, 0.4, 0.43])
B('Dates: <b>DD/MM/YYYY</b>. Money: <b>Rs. 100/-</b>. Write "Nil" for no fee.',
  'Short description: 2 to 3 lines with real numbers. No long stories.',
  'Write in your own simple words. <b>Never copy paragraphs</b> from other sites (copyright). Facts like dates and numbers are fine.',
  'Never claim things we do not do (we are not a government site, we do not use "AI-verified" claims).',
  'Use <b>!!red!!</b> only for real urgency (last date today, date extended).')

H2('5.4  Weekly tasks for editors')
B('Monday: check all posts expiring this week; extend where boards extended dates.',
  'Wednesday: review the 10 most visited posts (ask the owner) and improve their FAQs.',
  'Friday: check that each big exam has all its stages (Job, Admit Card, Answer Key, Result, Syllabus) with shared tags.',
  'Any day: delete duplicate posts (same exam posted twice).')

H2('5.5  Do and Don\'t')
T(['Do', 'Don\'t'], [
    ['Publish once after saving a batch.', 'Close the browser with changes still waiting.'],
    ['Check every AI draft against the official notice.', 'Publish an AI draft without reading it.'],
    ['Use official links only.', 'Link to other job portals or Telegram groups.'],
    ['Edit the same syllabus page every year.', 'Create a second syllabus page for the same exam.'],
    ['Use Copy to... for the next stage of an exam.', 'Type the whole post again from zero.'],
    ['Tell the owner about any error at once.', 'Hide mistakes or delete things to cover them.'],
], [0.5, 0.5])

# =====================================================================================
part(6, 'Troubleshooting',
     'Most problems have a simple cause. Find your problem in the table.')
T(['Problem', 'Likely reason', 'What to do'], [
    ['Red banner "Publishing problem"', 'GitHub token expired or wrong.', 'Tell the owner. Your changes stay saved in the browser; publish again after the fix.'],
    ['"Publish failed" pop-up', 'Login expired or GitHub problem.', 'Log in again (changes are kept) and click Publish again. If it repeats, tell the owner.'],
    ['Published but the live page did not change', 'The site is still rebuilding.', 'Wait 3 minutes and refresh. Dashboard Build card should show success. If it shows failure, tell the owner.'],
    ['Post not on the home page', 'It is a draft, expired, or the box shows only N rows.', 'Check status in Posts; check Expiry date; increase rows in Homepage manager.'],
    ['Admin page is blank', 'Old files cached in the browser.', 'Press Ctrl + Shift + R (hard reload) or clear the browser cache.'],
    ['Cannot log in', 'Wrong password or it was changed.', 'Ask the owner for the current password.'],
    ['Image card not showing in Social Share', 'Card is made during the rebuild.', 'Wait about 2 minutes after publishing.'],
    ['AI page says "No AI is connected"', 'AI service not ready.', 'Tell the owner.'],
    ['AI made wrong dates', 'AI misread the notice.', 'Correct by hand from the official notice. Never trust AI numbers.'],
    ['Post deleted by mistake', 'Bin was clicked.', 'If not yet published: click discard in the top bar. If published: owner restores it from GitHub history.'],
    ['Visitor says a link is broken', 'Official site changed its link.', 'Find the new official link, edit the post, publish.'],
], [0.27, 0.3, 0.43])

# =====================================================================================
part(7, 'The CEO / Owner Handbook',
     'The owner is responsible for the whole site: correct information, a working system, a trained team and steady growth. '
     'This part lists what the owner must do every day, week, month and year.')

H2('7.1  Your responsibilities')
T(['Area', 'What it means'], [
    ['<b>Accuracy and trust</b>', 'Every date, fee and link must be right. One wrong last date can cost a student a job form.'],
    ['<b>Team</b>', 'Hire, train (with this book), give and remove access, check output quality.'],
    ['<b>Growth</b>', 'Google ranking (SEO), social channel members, new features.'],
    ['<b>Tech health</b>', 'Keys and passwords, hosting dashboard, builds, backups.'],
    ['<b>Money</b>', 'Keep costs near zero; plan income (ads, partnerships) without hurting trust.'],
    ['<b>Legal and safety</b>', 'Disclaimer, privacy, no copied content, quick correction of errors.'],
], [0.25, 0.75])

H2('7.2  Daily (15 - 20 minutes)')
N('Open the live site on your phone. Does the home page load? Are today\'s posts there?',
  'Admin » Dashboard: no red banner, Build = success, Unpublished changes = 0 at day end.',
  'Spot-check 3 random new posts against the official notice (dates, fee, links).',
  'AI Automation: any red errors in Auto import or Recent activity?',
  'Messages: any complaint about wrong information? Get it fixed today.',
  'Glance at Telegram / WhatsApp channel growth.')

H2('7.3  Weekly (about 1 hour)')
B('<b>Google Search Console</b>: clicks, impressions, top search words, pages with errors.',
  '<b>Cloudflare Web Analytics</b>: top pages, visitors, where visitors come from.',
  'Team output: posts per day per person; quality of 10 random posts.',
  'Content gaps: big upcoming exams that have no post or no syllabus page.',
  'GitHub: confirm new commits are arriving (proof that publishing works).')

H2('7.4  Monthly')
B('Plan the next month\'s exam calendar (which big notifications, admit cards and results are expected).',
  'Choose the next feature to build (see 7.8) and approve it.',
  'Check free-plan limits in Cloudflare (Workers requests, R2 storage).',
  'Change the admin password if anyone left the team.',
  'Review syllabus pages for the new year\'s pattern.')

H2('7.5  Yearly')
B('Renew the domain name (when bought) well before the expiry date.',
  'Renew the <b>GitHub token</b> before it expires, or publishing will stop. Note its expiry date in your calendar.',
  'Review About, Privacy, Terms and Disclaimer pages.',
  'Refresh all syllabus pages for the new year.')

H2('7.6  Numbers to watch (KPIs)')
T(['Metric', 'Where to see it', 'Healthy sign'], [
    ['Posts published per day', 'Admin » Dashboard / Posts', 'Steady every day, including weekends'],
    ['Visitors per day', 'Cloudflare Web Analytics', 'Growing week by week'],
    ['Google clicks and impressions', 'Google Search Console', 'Growing; more pages getting clicks'],
    ['Click-through rate (CTR)', 'Google Search Console', 'Rising after title improvements'],
    ['Pages indexed by Google', 'Search Console » Pages', 'Close to the number of live posts'],
    ['Channel members', 'Telegram / WhatsApp', 'Growing daily'],
    ['Error reports from visitors', 'Admin » Messages', 'Few, and fixed the same day'],
], [0.33, 0.33, 0.34])

H2('7.7  Setup still pending (owner\'s to-do list)')
P('These features are already built in code but need one-time setup by the owner. Secrets are added in a terminal with '
  '<b>npx wrangler secret put NAME</b> (paste the value when asked), or in Cloudflare » Worker » Settings » Variables and Secrets.')
T(['Task', 'Why', 'How (short)'], [
    ['Buy and connect the domain rojgarresultjob.com', 'Brand, trust, better Google ranking.', 'Add to Cloudflare, add the domain to the Worker, then switch SITE_URL and MEDIA_BASE in wrangler.jsonc.'],
    ['Cloudflare Web Analytics token', 'See visitor numbers.', 'Cloudflare » Web Analytics » Add site » paste token in Admin » Settings.'],
    ['Google Search Console', 'See Google clicks; submit sitemap.', 'Add the site, verify, submit /sitemap-index.xml.'],
    ['Google Indexing key (GOOGLE_SA_KEY)', 'New pages reach Google faster.', 'Create a service account, add it as owner in Search Console, save its key as a secret.'],
    ['Phone alerts (OneSignal)', 'Bell button and push alerts for every new post.', 'Create a free OneSignal app; put the App ID in the code and ONESIGNAL_API_KEY as a secret.'],
    ['Telegram auto-post', 'Every new post goes to the channel by itself.', 'Create a bot with @BotFather, save TELEGRAM_BOT_TOKEN, add the bot as channel admin, set channel in Social Share.'],
    ['Real social links', 'Join buttons currently point to empty placeholders.', 'Admin » Settings » Social links.'],
    ['Second lock on /admin (Zero Trust)', 'Extra security: email code before the password.', 'Cloudflare Zero Trust » Access » protect /admin*.'],
    ['Free Gemini key (optional)', 'Better AI drafts, reads PDFs.', 'aistudio.google.com/apikey » save GEMINI_API_KEY.'],
    ['Real logo', 'Brand identity.', 'Replace the logo files when ready.'],
], [0.3, 0.28, 0.42])
box('note', 'Small known content fixes: the SSC CGL Tier 1 Result post still has an example.gov.in link; syllabus pages add "Download PDF" to the Google title although most syllabus pages have no PDF yet.')

H2('7.8  Growth roadmap (features planned, not yet built)')
T(['Idea', 'Benefit'], [
    ['"Remind me" button (Google Calendar) for last date / exam date', 'Students come back; fewer missed deadlines.'],
    ['Exam timeline (Form » Admit Card » Answer Key » Result) on each exam', 'Longer visits; strong internal links.'],
    ['My Applications tracker (extends Save)', 'Loyal returning users.'],
    ['State and qualification pages (10th pass jobs, UP govt jobs...)', 'Big SEO traffic from high-volume searches.'],
    ['New / Updated badges', 'Visitors spot fresh changes.'],
    ['Previous year papers and mock quizzes', 'New traffic source and time on site.'],
], [0.6, 0.4])

H2('7.9  Team and access')
T(['Role', 'Main work', 'Access'], [
    ['Owner / CEO', 'Everything in this part; final quality check.', 'Admin, GitHub, Cloudflare, all keys'],
    ['Senior editor', 'Daily posting, checks trainees\' posts, AI drafts.', 'Admin password'],
    ['Trainee editor', 'Posting under supervision for the first 2 weeks.', 'Admin password (changed when they leave)'],
    ['Social media', 'Social Share page, channel growth.', 'Admin password or only the channel apps'],
], [0.22, 0.48, 0.3])
box('warn', 'The admin panel has <b>one shared password</b> for everyone; it does not record who made a change. Give it only to trusted people, and change it the same day someone leaves (Cloudflare » Worker » Settings » ADMIN_PASSWORD).')

H2('7.10  Money and costs')
B('Current cost: <b>Rs. 0 per month</b> (Cloudflare free, R2 free up to 10 GB, GitHub free). Only the domain name will cost money once a year.',
  'Possible income later (suggestions): display ads once there is steady traffic and enough original content; book / course partnerships; promoting our own 108pdf.com tools.',
  'Rule: never use misleading ads, fake "Apply here" buttons or pop-ups that hide official links. Trust is the main asset.')

H2('7.11  Security rules')
N('Keep the admin password long and private; change it when staff changes.',
  'Never put passwords or keys inside the website files (an old password file was once publicly visible; it was removed).',
  'Keys (GitHub token, bot tokens, API keys) live only as Cloudflare secrets.',
  'Turn on two-step login for your Google, GitHub and Cloudflare accounts.',
  'If something looks hacked: change ADMIN_PASSWORD and the GitHub token first, then check GitHub history.')

H2('7.12  Legal and trust')
B('We are <b>not</b> a government website. The disclaimer is in the footer and on every post.',
  'Use only facts (dates, numbers, links) from other sites, never their written text or images.',
  'We store no visitor data on our server except contact-form messages. Saved jobs and eligibility details stay on the visitor\'s device.',
  'Fix reported errors on the same day.')

# =====================================================================================
part(8, 'Trainee Onboarding Plan (First Week)',
     'A new trainee can become a confident editor in one week by following this plan with a senior editor.')
T(['Day', 'Learn', 'Practice task'], [
    ['Day 1', 'Read Parts 1 and 2. Explore the live site on phone and computer, all 3 languages, dark mode, eligibility checker.', 'Write down 10 features from memory.'],
    ['Day 2', 'Read Part 3 (admin). Watch a senior editor publish.', 'Create 2 <b>drafts</b> (one job, one result) without publishing.'],
    ['Day 3', 'Read Part 4, Examples 1 to 4.', 'Make 3 posts; senior checks; then publish together.'],
    ['Day 4', 'Copy to category, AI drafts, Media uploads.', 'Turn 1 job into its admit card; check 2 AI drafts.'],
    ['Day 5', 'Social Share and Messages.', 'Share all new posts of the day on every app.'],
    ['Day 6', 'Part 5 (daily routine) and Part 6 (troubleshooting).', 'Run the full daily routine with supervision.'],
    ['Day 7', 'Self-check quiz below.', 'Run the daily routine alone; senior reviews at the end.'],
], [0.12, 0.5, 0.38])

H2('Self-check quiz')
N('You clicked Save. Can visitors see the post now?',
  'What should the Expiry date be for a job form?',
  'Which category never expires?',
  'How do you make the Admit Card post from an existing Job post fastest?',
  'What do you type to make text red?',
  'Why must the Age Limit table always be filled?',
  'Can you publish an AI draft without reading it?',
  'The top bar says "3 changes waiting to publish" and it is 9 pm. What do you do?',
  'A board extended the last date. Which three things do you change?',
  'Which links are allowed in Important Links?')
H3('Answers')
N('No. Only after clicking <b>Publish</b> and waiting 1 to 3 minutes.',
  'The last date to apply.',
  'Syllabus.',
  'Posts » Copy to... » Admit Card.',
  '!!text!!',
  'The Eligibility Checker and Age Calculator read it.',
  'Never. Always check against the official notice.',
  'Check the changes and click Publish before leaving.',
  'The Important Dates row, the key date and the expiry date (plus a red notice line).',
  'Official websites and our own uploaded PDFs only.')

# =====================================================================================
part('A', 'Appendix: Quick Reference')
H2('A.1  One-page cheat sheet')
T(['I want to...', 'Go to'], [
    ['Post a new job / result / admit card', 'Dashboard » + New ... (or Posts » New post)'],
    ['Make the next stage of an exam', 'Posts » Copy to... » category'],
    ['Make a post from an official PDF link', 'AI Automation » Make a post from any official link'],
    ['Extend a date', 'Open post » +7d next to Expiry date (or bulk Extend +7 days)'],
    ['Upload a PDF / image', 'Media / PDFs (or file icon inside the editor)'],
    ['Change home page banner / hot boxes', 'Homepage'],
    ['Share a post on social media', 'Social Share'],
    ['Read visitor messages', 'Messages'],
    ['Change social links / retention days', 'Settings'],
    ['Make everything live', 'Publish button (top bar)'],
], [0.5, 0.5])
H2('A.2  Keyboard shortcuts (visitor site)')
T(['Keys', 'Action'], [['Ctrl + K', 'Open search'], ['/', 'Open search'], ['Arrow up / down', 'Move in search results'], ['Enter', 'Open selected result'], ['Ctrl + Shift + R', 'Hard reload (fixes a blank admin page)']], [0.35, 0.65])
H2('A.3  Secret names (values are never written down here)')
T(['Name', 'Used for'], [
    ['ADMIN_PASSWORD', 'Admin login'], ['SESSION_SECRET', 'Keeps logins safe'], ['GITHUB_TOKEN', 'Publishing (renew before it expires)'],
    ['ONESIGNAL_API_KEY', 'Phone alerts'], ['TELEGRAM_BOT_TOKEN', 'Telegram auto-post'], ['GEMINI_API_KEY / OPENROUTER_API_KEY', 'Optional better AI'],
    ['GOOGLE_SA_KEY', 'Google Indexing API'],
], [0.45, 0.55])

S.append(Spacer(1, 30))
S.append(Paragraph(fix('<i>End of the handbook. Keep it updated: every new feature = one new section.</i>'), ParagraphStyle('end', parent=sBody, alignment=TA_CENTER, textColor=GRAY)))

# =====================================================================================
#                                   PAGE LAYOUT
# =====================================================================================
def cover(c, doc):
    c.saveState()
    c.setFillColor(INK); c.rect(0, PH - 120 * mm, PW, 120 * mm, fill=1, stroke=0)
    c.setFillColor(MAROON); c.rect(0, PH - 124 * mm, PW, 4 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont('Times-Roman', 14); c.drawString(M, PH - 40 * mm, 'ROJGAR RESULT JOB')
    c.setFont('Times-Bold', 38); c.drawString(M, PH - 62 * mm, 'Team Handbook')
    c.setFont('Times-Italic', 17); c.drawString(M, PH - 76 * mm, 'Every feature, the admin panel, daily work')
    c.drawString(M, PH - 85 * mm, 'and the owner\'s duties, with examples')
    c.setFont('Times-Roman', 12); c.drawString(M, PH - 105 * mm, EDITION)
    c.setFillColor(INK); c.setFont('Times-Bold', 14); c.drawString(M, 95 * mm, 'Inside this book')
    c.setFont('Times-Roman', 12.5)
    for i, t in enumerate(['1. Meet the website', '2. Every feature (visitor side)', '3. Admin panel guide', '4. Worked examples',
                           '5. Daily work routine', '6. Troubleshooting', '7. CEO / Owner handbook', '8. Trainee onboarding plan']):
        c.drawString(M + 4 * mm, 86 * mm - i * 6.5 * mm, t)
    c.setFillColor(GRAY); c.setFont('Times-Italic', 10)
    c.drawString(M, 18 * mm, 'Private - for the Rojgar Result Job team only.  Prepared for Siddharth Ojha.')
    c.restoreState()

def body(c, doc):
    c.saveState()
    c.setStrokeColor(LINE); c.setLineWidth(0.5)
    c.line(M, PH - 13 * mm, PW - M, PH - 13 * mm)
    c.line(M, 13 * mm, PW - M, 13 * mm)
    c.setFont('Times-Italic', 9); c.setFillColor(GRAY)
    c.drawString(M, PH - 11 * mm, BOOK)
    c.drawRightString(PW - M, 8.5 * mm, f'Page {doc.page}')
    c.drawString(M, 8.5 * mm, EDITION)
    c.restoreState()

class Book(BaseDocTemplate):
    def afterFlowable(self, f):
        bk = getattr(f, '_bk', None)
        if bk:
            key, level = bk
            text = getattr(f, '_toc', None) or f.getPlainText()
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, level=level, closed=level == 0)
            self.notify('TOCEntry', (level, text, self.page, key))

doc = Book(OUT, pagesize=A4, leftMargin=M, rightMargin=M, topMargin=20 * mm, bottomMargin=20 * mm,
           title='Rojgar Result Job - Team Handbook', author='Siddharth Ojha', subject='Features, admin guide, daily work, CEO duties')
frame = Frame(M, 18 * mm, W, PH - 38 * mm, id='f')
doc.addPageTemplates([PageTemplate('cover', [Frame(M, M, W, PH - 2 * M)], onPage=cover), PageTemplate('body', [frame], onPage=body)])
story = [NextPageTemplate('body'), PageBreak()] + S
doc.multiBuild(story)
print('Wrote', OUT)

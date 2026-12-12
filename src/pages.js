// The conversion pages: one page per conversion people search for, such as /heic-to-jpg/.
// Pure data and text, so the build can import it in Node. The page itself is the same
// converter, set to the pair, with a short guide underneath written for that pair.
import { FORMATS, engineFor } from './formats.js';

// What people call each format in a search, and the word used in the page address.
const NAME = {
  jpg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', heic: 'HEIC', gif: 'GIF', bmp: 'BMP', tiff: 'TIFF', ico: 'ICO', svg: 'SVG',
  mp4: 'MP4', mov: 'MOV', webm: 'WebM', mkv: 'MKV',
  mp3: 'MP3', wav: 'WAV', m4a: 'M4A', aac: 'AAC', ogg: 'OGG', flac: 'FLAC',
  pdf: 'PDF', docx: 'Word', md: 'Markdown', html: 'HTML', txt: 'Text',
  xlsx: 'Excel', csv: 'CSV', tsv: 'TSV',
  json: 'JSON', yaml: 'YAML', toml: 'TOML', xml: 'XML',
  srt: 'SRT', vtt: 'VTT', zip: 'ZIP', tar: 'TAR', tgz: 'TAR.GZ',
};
const SLUG = { docx: 'word', xlsx: 'excel', md: 'markdown', txt: 'text', tgz: 'tar-gz' };

// The things themselves, as someone would say them: "Turn HEIC photos into JPG pictures".
const THING = {
  heic: 'HEIC photos', jpg: 'JPG pictures', png: 'PNG pictures', webp: 'WebP pictures', avif: 'AVIF pictures', gif: 'GIFs',
  bmp: 'BMP pictures', tiff: 'TIFF pictures', ico: 'icons', svg: 'SVG drawings',
  mp4: 'MP4 videos', mov: 'MOV videos', webm: 'WebM videos', mkv: 'MKV videos',
  mp3: 'MP3 files', wav: 'WAV files', m4a: 'M4A files', aac: 'AAC files', ogg: 'OGG files', flac: 'FLAC files',
  pdf: 'PDFs', docx: 'Word documents', md: 'Markdown files', html: 'web pages', txt: 'text files',
  xlsx: 'Excel workbooks', csv: 'CSV files', tsv: 'TSV files',
  json: 'JSON files', yaml: 'YAML files', toml: 'TOML files', xml: 'XML files',
  srt: 'SRT subtitles', vtt: 'VTT subtitles', zip: 'ZIP files', tar: 'TAR files', tgz: 'TAR.GZ files',
};

// One or two plain sentences on each format: what it is and where you meet it.
export const ABOUT = {
  jpg: 'JPG (or JPEG) is the most common picture format. Cameras and phones save photos as JPG, and every app and website can open it. It keeps files small by dropping detail you rarely notice, and it has no transparency.',
  png: 'PNG keeps every pixel exactly and can be see-through, which makes it right for screenshots, logos and graphics. Photos saved as PNG are much larger than as JPG.',
  webp: 'WebP is a picture format made for the web. It is usually smaller than JPG or PNG at the same quality and can be see-through, but some older apps still can’t open it.',
  avif: 'AVIF is a newer picture format that makes very small files at good quality. Modern browsers open it; many desktop apps don’t yet.',
  heic: 'HEIC (or HEIF) is the format iPhones and iPads save photos in. It is about half the size of JPG, but Windows, many websites and older apps can’t open it.',
  gif: 'GIF is an old format for short looping animations and simple graphics. It can show only 256 colours at a time, so photos look grainy and animations get large.',
  bmp: 'BMP is an uncompressed Windows picture format. The files are large, so it is mostly used by older software.',
  tiff: 'TIFF is used for scans, printing and professional photo work. It can be very large and most browsers can’t show it.',
  ico: 'ICO is the Windows icon format, also used for website icons (favicons). One file holds the same picture at several sizes.',
  svg: 'SVG is a drawing made of shapes rather than pixels, so it stays sharp at any size. Logos and icons on the web are often SVG.',
  mp4: 'MP4 is the most widely played video format. Phones, browsers, TVs and video sites all accept it.',
  mov: 'MOV is Apple’s QuickTime video format, used by iPhones and Macs. Windows and some websites don’t accept it.',
  webm: 'WebM is an open video format made for the web. Browsers and screen recorders use it, but iPhones and some editors handle it poorly.',
  mkv: 'MKV (Matroska) is a container that can hold almost any video, sound and subtitles. Media players like VLC open it; phones and editors often don’t.',
  mp3: 'MP3 is the most widely played sound format. Every phone, car and music player understands it.',
  wav: 'WAV is uncompressed sound. It keeps full quality and is easy to edit, but it takes about ten times the space of an MP3.',
  m4a: 'M4A is sound in AAC, saved in an MP4 file. Apple devices use it for music and voice memos.',
  aac: 'AAC is the sound format used inside MP4 and M4A files. As a bare .aac file it is less widely supported.',
  ogg: 'OGG holds sound compressed with Opus or Vorbis. Voice messages from WhatsApp and Telegram are often OGG or OPUS files.',
  flac: 'FLAC is lossless sound: it keeps the recording exactly, at roughly half the size of WAV.',
  pdf: 'PDF is the format for documents that should look the same everywhere, for sending, printing and signing.',
  docx: 'DOCX is the Word document format, used by Microsoft Word, Google Docs, Pages and LibreOffice.',
  md: 'Markdown is plain text with simple marks for headings, lists and links. Notes apps, GitHub and many writing tools use it.',
  html: 'HTML is the format of web pages. Any browser can open an HTML file.',
  txt: 'A text file holds words and nothing else: no fonts, pictures or layout. Every device can open one.',
  xlsx: 'XLSX is the Excel workbook format, also used by Google Sheets, Numbers and LibreOffice. One file can hold several sheets.',
  csv: 'CSV is a table saved as plain text, with commas between the columns. Almost every spreadsheet, database and app can import it.',
  tsv: 'TSV is like CSV but with tabs between the columns, which avoids trouble with commas inside values.',
  json: 'JSON is the most common format for data exchanged between apps and websites.',
  yaml: 'YAML is a data format written to be easy to read. It is used for settings files and in tools like Docker and GitHub Actions.',
  toml: 'TOML is a simple format for settings files, used by Python and Rust projects among others.',
  xml: 'XML is an older, wordy data format still used by many business systems, feeds and office files.',
  srt: 'SRT is the most common subtitle format. Video players, YouTube and editors all accept it.',
  vtt: 'VTT (WebVTT) is the subtitle format used by web video players.',
  zip: 'ZIP packs files and folders into one smaller file. Every computer can open it.',
  tar: 'TAR bundles files and folders into one file without compressing them. It is common on Linux and macOS.',
  tgz: 'TAR.GZ (or TGZ) is a TAR file that has been compressed with gzip. Software downloads for Linux often come this way.',
};

// [from, to, slug word for from (optional), display name for from (optional)]
const PAIRS = [
  // pictures
  ['heic', 'jpg'], ['heic', 'png'], ['heic', 'pdf'], ['heic', 'webp'],
  ['webp', 'jpg'], ['webp', 'png'], ['webp', 'gif'],
  ['png', 'jpg'], ['jpg', 'png'], ['jpg', 'pdf'], ['png', 'pdf'], ['png', 'webp'], ['jpg', 'webp'],
  ['avif', 'jpg'], ['avif', 'png'], ['png', 'avif'], ['jpg', 'avif'],
  ['png', 'ico'], ['jpg', 'ico'], ['svg', 'png'], ['svg', 'jpg'], ['svg', 'pdf'],
  ['gif', 'mp4'], ['gif', 'png'], ['gif', 'webm'],
  ['tiff', 'jpg'], ['tiff', 'pdf'], ['tiff', 'png'], ['bmp', 'jpg'], ['bmp', 'png'], ['ico', 'png'],
  // video
  ['mov', 'mp4'], ['mp4', 'mp3'], ['mp4', 'gif'], ['webm', 'mp4'], ['mkv', 'mp4'], ['mp4', 'webm'],
  ['mov', 'gif'], ['webm', 'gif'], ['mov', 'mp3'], ['webm', 'mp3'], ['mp4', 'wav'], ['mkv', 'mp3'], ['mp4', 'm4a'], ['mp4', 'mov'],
  // sound
  ['wav', 'mp3'], ['m4a', 'mp3'], ['flac', 'mp3'], ['ogg', 'mp3'], ['ogg', 'mp3', 'opus', 'Opus'], ['aac', 'mp3'],
  ['mp3', 'wav'], ['m4a', 'wav'], ['flac', 'wav'], ['wav', 'flac'], ['mp3', 'm4a'], ['ogg', 'wav'],
  // documents
  ['docx', 'pdf'], ['md', 'pdf'], ['md', 'docx'], ['html', 'pdf'], ['txt', 'pdf'], ['md', 'html'],
  ['docx', 'md'], ['docx', 'html'], ['docx', 'txt'], ['html', 'md'], ['html', 'docx'], ['txt', 'docx'],
  ['pdf', 'jpg'], ['pdf', 'png'], ['pdf', 'txt'],
  // tables
  ['xlsx', 'csv'], ['csv', 'xlsx'], ['xlsx', 'json'], ['csv', 'json'], ['xlsx', 'pdf'], ['csv', 'pdf'],
  ['csv', 'md'], ['csv', 'html'], ['tsv', 'csv'], ['csv', 'tsv'], ['xlsx', 'html'],
  // data
  ['json', 'csv'], ['json', 'xlsx'], ['json', 'yaml'], ['yaml', 'json'], ['json', 'xml'], ['xml', 'json'],
  ['toml', 'json'], ['json', 'toml'], ['yaml', 'toml'], ['toml', 'yaml'], ['xml', 'yaml'],
  // subtitles and archives
  ['srt', 'vtt'], ['vtt', 'srt'], ['srt', 'txt'],
  ['tgz', 'zip'], ['tar', 'zip'], ['zip', 'tgz'],
];

const slugWord = (id) => SLUG[id] || id;
export const nameOf = (id) => NAME[id] || id.toUpperCase();

export const PAGES = PAIRS.map(([from, to, word, label]) => {
  if (!engineFor(from, to)) throw new Error(`No route for the page ${from} to ${to}`);
  const fromName = label || nameOf(from);
  return {
    from, to, fromName, toName: nameOf(to),
    slug: `${word || slugWord(from)}-to-${slugWord(to)}`,
    fromThing: label ? `${label} files` : THING[from],
    toThing: THING[to],
  };
});

const fam = (id) => FORMATS[id].family;
const LOSSY_SOUND = new Set(['mp3', 'm4a', 'aac', 'ogg']);
const SEE_THROUGH = new Set(['png', 'webp', 'avif', 'gif', 'ico', 'svg', 'tiff', 'heic']);
const VIDEO = new Set(['mp4', 'mov', 'webm', 'mkv']);

/** What to know about this particular pair: honest, specific, a few sentences. */
export function notesFor({ from, to, fromName, toName }) {
  const n = [];
  const ff = fam(from), tf = fam(to);
  if (ff === 'image' && tf === 'image') {
    if (from === 'gif') n.push(`Only the first frame of an animated GIF is kept. To keep the movement, convert the GIF to MP4 instead.`);
    if ((to === 'jpg' || to === 'bmp') && SEE_THROUGH.has(from)) n.push(`${toName} can’t be see-through, so any transparent areas become white.`);
    if (to === 'jpg' || to === 'webp') n.push(`Quality is set to 85 out of 100, which looks the same as the original to most eyes. Press Adjust on the result to change the quality or make the picture smaller.`);
    if (to === 'avif') n.push(`Quality is set to 60 out of 100, a good balance for AVIF. AVIF takes a moment longer to make than other formats.`);
    if (to === 'png') n.push(`PNG keeps every pixel, so the file may be larger than the ${fromName} you started with.`);
    if (to === 'ico') n.push(`The icon holds your picture at 16, 24, 32, 48, 64, 128 and 256 pixels. A square picture works best.`);
    if (to === 'gif') n.push(`GIF can show only 256 colours, so photos lose some smoothness.`);
    if (from === 'svg') n.push(`The drawing is turned into pixels at least 1024 pixels on its longest side, so it stays sharp.`);
    if (from === 'heic') n.push(`Your photo keeps its full size. Recast reads HEIC itself, so this works on Windows and Android too.`);
  }
  if (ff === 'image' && to === 'pdf') {
    n.push(`Each picture becomes one page the same size as the picture; press Adjust to use A4 or US Letter pages instead.`);
    n.push(`To put several pictures into one PDF, open them together and press Combine into one PDF. The pages follow the order of the files.`);
  }
  if (from === 'gif' && VIDEO.has(to)) n.push(`A video of a GIF is usually far smaller and plays in places that don’t accept GIFs. See-through parts become white.`);
  if (VIDEO.has(from) && VIDEO.has(to)) {
    n.push(`When the picture and sound inside the ${fromName} already suit ${toName}, Recast copies them across without re-encoding. That takes seconds and loses no quality.`);
    n.push(`Otherwise they are re-encoded using your device’s own video encoder. Press Adjust to make the video smaller or lower its resolution.`);
  }
  if (VIDEO.has(from) && to === 'gif') n.push(`GIFs get big quickly, so Recast makes one 480 pixels wide, at 12 frames a second, from the first 15 seconds. Press Adjust to change any of these.`);
  if (VIDEO.has(from) && tf === 'audio') n.push(`Only the sound is kept; the picture is left out.`);
  if (tf === 'audio') {
    if (to === 'wav') n.push(`WAV is uncompressed, so the file will be several times larger than the ${fromName}.`);
    else if (to === 'flac') n.push(`FLAC keeps the sound exactly as it is in the file you open.`);
    else if (LOSSY_SOUND.has(from) || ff === 'video') n.push(`Converting between compressed formats loses a little quality each time; at the default high quality you are very unlikely to hear it.`);
    else n.push(`${toName} is compressed, so the file will be much smaller than the ${fromName}. The default is high quality; press Adjust for a smaller file.`);
  }
  if (from === 'docx') n.push(`Recast reads the text, headings, lists, tables, links and pictures of the document. Page layout, fonts and colours are not carried over.`);
  if ((ff === 'document' || ff === 'sheet') && to === 'pdf' && from !== 'pdf') {
    n.push(`Pages are A4; press Adjust for US Letter.`);
    n.push(`The PDF uses a font that covers Latin, Greek and Cyrillic letters. Text in other scripts, such as Chinese, Arabic or Hindi, doesn’t print yet.`);
  }
  if (from === 'pdf' && tf === 'image') n.push(`Each page becomes its own picture, at twice the normal sharpness; press Adjust for print sharpness. A PDF with several pages gives you all the pictures together in one ZIP.`);
  if (from === 'pdf' && to === 'txt') n.push(`Recast takes out the text stored in the PDF. Scanned pages are photographs of text, so they have no text to take out.`);
  if (from === 'md') n.push(`Headings, lists, links, tables, code and quotes carry over.`);
  if (from === 'xlsx') n.push(`Cells keep their values; formulas are saved as their results.`);
  if (from === 'xlsx' && (to === 'csv' || to === 'tsv')) n.push(`A ${toName} file holds one table, so each sheet in the workbook becomes its own file.`);
  if (ff === 'sheet' && to === 'xlsx') n.push(`Numbers stay numbers, so you can add them up and sort them in Excel straight away.`);
  if (from === 'json' && (to === 'csv' || to === 'xlsx')) n.push(`The JSON should be a list of records. Nested values are spread into columns with names like address.city.`);
  if (to === 'toml') n.push(`TOML has no empty value, so empty (null) values are left out.`);
  if (tf === 'subtitle') n.push(`Every cue keeps its timing and text.`);
  if (ff === 'subtitle' && to === 'txt') n.push(`Only the spoken lines are kept, without numbers or timings.`);
  if (tf === 'archive') n.push(`Every file and folder inside carries over with its name and place.`);
  return n;
}

/** Questions people ask, answered for this pair. */
export function questionsFor(p) {
  const q = [
    [`Is it safe to convert my ${p.fromThing} here?`, `Yes. Recast runs entirely in your browser. Your files are never uploaded or seen by anyone, which you can check by turning off your internet connection after the page loads: it keeps working.`],
    [`Is there a limit?`, `There is no file count, size cap, watermark or sign-up. Very large files are limited only by your device’s memory.`],
    [`Can I convert several ${p.fromThing} at once?`, `Yes. Choose or drop as many as you like and each one is converted to ${p.toName}. Press Save all to get them in one ZIP.`],
    [`Does it work on a phone?`, `Yes, in any up-to-date browser on iPhone, Android, Windows, Mac or Linux. You can also install Recast from your browser’s menu, so it opens like an app and works offline.`],
  ];
  return q;
}

export const FAMILY_ORDER = ['image', 'video', 'audio', 'document', 'sheet', 'data', 'subtitle', 'archive'];

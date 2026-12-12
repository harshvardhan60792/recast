// The settings shown under "Adjust" on a result. Defaults are what a conversion uses
// when you just press a format, so the first result is already a good one.
import { FORMATS } from './formats.js';

const SIDES = [['', 'Original size'], ['4096', 'Up to 4096 px'], ['2048', 'Up to 2048 px'], ['1280', 'Up to 1280 px'], ['640', 'Up to 640 px']];
const PAGE = [['a4', 'A4'], ['letter', 'US Letter']];
const QUALITY = [['low', 'Smallest file'], ['medium', 'Balanced'], ['high', 'High quality'], ['best', 'Best quality']];

export function optionsFor(from, to) {
  const fam = FORMATS[from]?.family;
  const o = [];
  if (fam === 'image' && to !== 'mp4' && to !== 'webm') {
    if (to === 'jpg' || to === 'webp') o.push({ id: 'quality', label: 'Quality', type: 'range', min: 40, max: 100, step: 5, default: 85 });
    if (to === 'avif') o.push({ id: 'quality', label: 'Quality', type: 'range', min: 30, max: 95, step: 5, default: 60 });
    if (to === 'pdf') o.push({ id: 'page', label: 'Page', type: 'select', choices: [['', 'Same size as the picture'], ...PAGE], default: '' });
    if (to !== 'ico') o.push({ id: 'maxSide', label: 'Size', type: 'select', choices: SIDES, default: '' });
  }
  if ((fam === 'video' || from === 'gif') && ['mp4', 'webm', 'mov', 'mkv'].includes(to)) {
    o.push({ id: 'quality', label: 'Quality', type: 'select', choices: QUALITY, default: 'high' });
    if (fam === 'video') o.push({ id: 'maxHeight', label: 'Size', type: 'select', choices: [['', 'Original size'], ['1080', '1080p'], ['720', '720p'], ['480', '480p']], default: '' });
  }
  if (fam === 'video' && to === 'gif') {
    o.push({ id: 'width', label: 'Width', type: 'select', choices: [['320', '320 px'], ['480', '480 px'], ['640', '640 px'], ['800', '800 px']], default: '480' });
    o.push({ id: 'fps', label: 'Smoothness', type: 'select', choices: [['8', '8 frames a second'], ['12', '12 frames a second'], ['15', '15 frames a second'], ['24', '24 frames a second']], default: '12' });
    o.push({ id: 'seconds', label: 'Length', type: 'select', choices: [['5', 'First 5 seconds'], ['15', 'First 15 seconds'], ['30', 'First 30 seconds'], ['60', 'First minute']], default: '15' });
  }
  if ((fam === 'audio' || fam === 'video') && ['mp3', 'm4a', 'ogg'].includes(to)) {
    o.push({ id: 'quality', label: 'Quality', type: 'select', choices: QUALITY, default: 'high' });
  }
  if ((fam === 'document' || fam === 'sheet') && to === 'pdf' && from !== 'pdf') o.push({ id: 'page', label: 'Page', type: 'select', choices: PAGE, default: 'a4' });
  if (from === 'pdf' && (to === 'png' || to === 'jpg')) o.push({ id: 'scale', label: 'Sharpness', type: 'select', choices: [['1', 'Screen (72 dpi)'], ['2', 'Sharp (144 dpi)'], ['3', 'Print (216 dpi)']], default: '2' });
  return o;
}

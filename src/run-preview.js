// Stands in for run.js in the look-and-feel preview (RECAST_PREVIEW=1), which carries
// no converters. Every job ends with a plain message instead of a result.
const OFF = 'Converting is switched off in this preview, which only shows the look. It works on the published site.';
const off = () => ({ promise: Promise.reject(new Error(OFF)), cancel() {} });

export function warm() {}
export function convert() { return off(); }
export function combinePdf() { return Promise.reject(new Error(OFF)); }
export async function pdfThumb() { throw new Error(OFF); }
export async function zip() { throw new Error(OFF); }

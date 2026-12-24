const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', laquo: '«', raquo: '»',
  ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', bull: '•', shy: '\u00ad',
};

export function decodeEntities(text) {
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, decimal, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (decimal) return String.fromCodePoint(Number(decimal));
    return ENTITIES[name] ?? match;
  });
}

export function plainText(html) {
  const text = String(html || '')
    .replace(/<br\b[^>]*>|<\/?p\b[^>]*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>|<!--.*?-->/gis, '');
  return decodeEntities(text).trim();
}

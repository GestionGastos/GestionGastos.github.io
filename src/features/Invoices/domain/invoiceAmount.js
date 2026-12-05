export function parseInvoiceAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  let text = String(value ?? '').trim().replace(/[^\d,.-]/g, '');
  if (!text) return 0;

  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    const decimalSeparator = comma > dot ? ',' : '.';
    const thousandsSeparator = decimalSeparator === ',' ? '.' : ',';
    text = text.split(thousandsSeparator).join('');
    if (decimalSeparator === ',') text = text.replace(',', '.');
  } else if (comma >= 0) {
    const decimals = text.length - comma - 1;
    text = decimals > 0 && decimals <= 2 ? text.replace(',', '.') : text.replace(/,/g, '');
  } else if (dot >= 0) {
    const decimals = text.length - dot - 1;
    if (decimals === 3) text = text.replace(/\./g, '');
    else if (text.indexOf('.') !== dot) text = text.replace(/\./g, '');
  }

  const amount = Number(text);
  return Number.isFinite(amount) ? amount : 0;
}

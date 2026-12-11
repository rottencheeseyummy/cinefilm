export function srtToVtt(input: string): string {
  const cleaned = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (/^WEBVTT/i.test(cleaned)) return cleaned;

  const converted = cleaned
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
    .replace(/^\d+\n(?=\d{2}:\d{2}:\d{2}\.\d{3})/gm, '');

  return `WEBVTT\n\n${converted}\n`;
}
